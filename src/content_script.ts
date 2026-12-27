import { FipeError, fipeErrorMessage, FipeService } from './fipe_service';
import { CalculationResult } from './types';
import { bidRange, calculate, CURRENCY_PATTERN, dealScore, extractCurrency, Fees, PageFees, parseBidInput, parseCurrency } from './lib';
import { affectsCard, getAutoLookupEnabled, getSettings, getToken, isSiteEnabled, setStored, AUTO_LOOKUP_KEY } from './settings';
import { looksLikeVehicle, ParsedVehicle, parseVehicle } from './vehicle_text';
import { mergePageFees, parsePageFees, pickBidText } from './page_parse';
import { selectors, siteForHost } from './sites';
import { isContextInvalidated, StorageSetResult } from './storage';
import { categoryOf, Selection, showVehiclePicker } from './vehicle_picker';
import { LotStore, lotKey } from './lot_store';
import { BidReport } from './bid_alerts';
import { lotSummary, reportIssueUrl } from './share';
import { LotNotes, mountLotNotes } from './lot_notes';
import { detectRisks, Risk } from './risks';
import { LOGO, RadarEntry, updateRadar } from './radar';

// Which auction site this tab is on; null only in tests that load the script on another host.
const SITE = siteForHost(window.location.hostname);
const IS_FREITAS = SITE?.id === 'freitas';
// Freitas prints Detran names ("FIAT/UNO MILLE, 08/09"); every site may print free text ("Fiat Uno 1.0 2012/2013").
const DETRAN_PATTERN = /(?:[^/\s,]+\/)?[^/,]+\/[^,]+,\s*\d{2}\/\d{2}/i;
const isVehicleText = (text: string) => DETRAN_PATTERN.test(text) || looksLikeVehicle(text);
const DETAIL_PANEL_ID = 'fipe-detail-helper';
const COLOR_GOOD = '#43e5a0';
const COLOR_BAD = '#ff8a65';

let ipvaTimer: number | null = null;
function setIpvaFee(value: number): Promise<StorageSetResult> {
  if (ipvaTimer !== null) window.clearTimeout(ipvaTimer);
  return new Promise((resolve) => {
    ipvaTimer = window.setTimeout(() => {
      ipvaTimer = null;
      void setStored({ ipvaFee: value }).then(resolve);
    }, 500);
  });
}

/** Fees stated on the page: the site's fee blocks first, then the lot's own text. IPVA "pago" anywhere counts. */
function extractFeesFromPage(root: ParentNode, scope: Element): PageFees {
  const blocks = [...root.querySelectorAll(SITE?.fees?.join(',') || 'ul.small.text-secondary')].map(el => parsePageFees(el.textContent || ''));
  const scopeFees = parsePageFees(pageText(scope));
  const bodyText = root instanceof Document ? root.body?.textContent || '' : '';
  const ipva = parsePageFees(bodyText.match(/IPVA[^.\n]{0,40}/gi)?.join(' ') ?? '');
  // Freitas has worked from its fee lists alone for long; other sites state fees in free text inside the lot.
  return IS_FREITAS ? mergePageFees(...blocks, { ipvaPaid: scopeFees.ipvaPaid || ipva.ipvaPaid }) : mergePageFees(...blocks, scopeFees, { ipvaPaid: ipva.ipvaPaid });
}

function getTextContent(element: Element | null): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() || '';
}

function isVisible(element: Element): boolean {
  const htmlElement = element as HTMLElement;
  return Boolean(htmlElement.offsetWidth || htmlElement.offsetHeight || htmlElement.getClientRects().length);
}

const OWN_UI = '.fipe-helper-container, .fipe-modal-overlay, .fipe-radar';

/** Page text only: our own panel must never be read back as lot data (it holds the very numbers we compute). */
function pageText(element: Element): string {
  if (!element.querySelector(OWN_UI)) return getTextContent(element);
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll(OWN_UI).forEach(node => node.remove());
  return getTextContent(clone);
}

/** The lot's visible text as one block per text node, without our own panel, for the red-flag scan. */
function textBlocks(scope: Element): string[] {
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest(`${OWN_UI}, script, style, noscript`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const blocks: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (text) blocks.push(text);
  }
  return blocks;
}

function findElementsByText(root: ParentNode, pattern: RegExp): HTMLElement[] {
  const matches: HTMLElement[] = [];

  if (root instanceof Element) {
    const rootText = pageText(root);
    if (rootText && pattern.test(rootText)) {
      matches.push(root as HTMLElement);
    }
  }

  const elements = root.querySelectorAll('div, span, p, h1, h2, h3, h4, td, li, small, strong, a');
  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    if (element.closest(OWN_UI) || !isVisible(element)) continue;
    const text = pageText(element);
    if (!text || text.length > 600) continue;
    if (pattern.test(text)) {
      matches.push(element as HTMLElement);
    }
  }

  return matches;
}

const DESCRIPTION_SELECTORS = selectors(SITE, 'titles');

/** Number of distinct vehicle descriptions inside a node (including the node itself). */
function countDescriptions(root: HTMLElement): number {
  const found = new Set<Element>();
  const candidates = [...(root.matches(DESCRIPTION_SELECTORS.join(',')) ? [root] : []), ...root.querySelectorAll(DESCRIPTION_SELECTORS.join(','))];
  for (const el of candidates) {
    if (isVehicleText(getTextContent(el))) found.add(el);
  }
  return found.size;
}

function findDescriptionElement(root: ParentNode): HTMLElement | null {
  for (const selector of DESCRIPTION_SELECTORS) {
    const elements = root.querySelectorAll(selector);
    for (let index = 0; index < elements.length; index += 1) {
      if (elements[index].closest(OWN_UI)) continue;
      const text = getTextContent(elements[index]);
      if (isVehicleText(text)) {
        return elements[index] as HTMLElement;
      }
    }
  }

  const textMatches = findElementsByText(root, IS_FREITAS ? DETRAN_PATTERN : /\d{2}/);
  return textMatches.find(element => isVehicleText(getTextContent(element))) || null;
}

function findBidText(root: ParentNode): string {
  for (const selector of SITE?.bids ?? ['#hdMaiorLance', '#dvMaiorLance', '[id*="MaiorLance"]', '[class*="MaiorLance"]']) {
    const elements = root.querySelectorAll(selector);
    for (let index = 0; index < elements.length; index += 1) {
      const element = elements[index];
      if (selector !== '#hdMaiorLance' && !isVisible(element)) continue;

      if (element.closest(OWN_UI)) continue;
      const inputValue = (element as HTMLInputElement).value;
      if (inputValue) {
        const value = parseBidInput(inputValue);
        if (value > 0) {
          return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        }
      }

      const text = getTextContent(element);
      // Freitas' bid boxes hold only the bid; elsewhere a generic box may also hold fees, so pick among its texts.
      const currency = IS_FREITAS ? extractCurrency(text) : (text.length < 120 && /lance|valor|bid/i.test(text) ? pickBidText([text]) : null);
      if (currency && currency !== '0') return currency;
    }
  }

  return pickBidText(findElementsByText(root, CURRENCY_PATTERN).map(element => pageText(element)));
}

function ensureContainer(host: HTMLElement, insertionTarget: HTMLElement, id?: string): HTMLElement {
  let container = id
    ? host.querySelector<HTMLElement>(`#${id}`)
    : host.querySelector<HTMLElement>('.fipe-helper-container[data-role="lot"]');

  if (!container) {
    container = document.createElement('div');
    container.className = 'fipe-helper-container';
    container.dataset.role = 'lot';
    if (id) container.id = id;
    insertionTarget.appendChild(container);
  }

  // Ensure structure supports the new manual/auto UI.
  let controls = container.querySelector<HTMLElement>('.fipe-controls');
  if (!controls) {
    controls = document.createElement('div');
    controls.className = 'fipe-controls';
    container.prepend(controls);
  }

  let results = container.querySelector<HTMLElement>('.fipe-results');
  if (!results) {
    results = document.createElement('div');
    results.className = 'fipe-results';
    container.appendChild(results);
  }

  return container;
}

function getResultsContainer(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('.fipe-results') ?? container;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}

interface LotContext {
  root: ParentNode;
  /** The element holding just this lot's text (a card, or the detail column), scanned for red flags. */
  scope: Element;
  description: string;
  bidText: string;
}

/** Brand, model and year of a lot. Detail pages often show the year apart from the title ("Ano/Modelo: 2013"). */
function parseLot(ctx: LotContext): ParsedVehicle | null {
  return parseVehicle(ctx.description, pageText(ctx.scope).slice(0, 3000));
}

const contexts = new WeakMap<HTMLElement, LotContext>();
const notes = new WeakMap<HTMLElement, LotNotes>();
// Vehicle picked manually for a lot; survives re-renders until the lot's description changes.
const overrides = new WeakMap<HTMLElement, Selection>();
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

interface FipeInfo { value: number; model: string; reference: string; approximate?: boolean }
/** What the last render was computed from, so the bid simulator can recompute without touching the page. */
interface View { fipe: FipeInfo | null; risks: Risk[]; settings: Fees; pageFees: PageFees; /** 0 when the page shows no bid. */ bid: number }
const views = new WeakMap<HTMLElement, View>();

const RING = 2 * Math.PI * 42;
const svg = (body: string, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  notFound: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8.5 8.5l5 5M13.5 8.5l-5 5"/>', 22),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 22),
  offline: svg('<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M12 19h.01M3 3l18 18"/>', 22),
  refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>'),
  alert: svg('<path d="M12 3 2 21h20L12 3Z"/><path d="M12 10v5M12 18h.01"/>', 12),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>', 12),
  chevron: svg('<path d="m6 9 6 6 6-6"/>', 14),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
};

function row(label: string, value: string, extra = ''): string {
  return `<div class="fipe-row"${extra}><span class="fipe-label">${label}</span><span class="fipe-value">${value}</span></div>`;
}

function stat(label: string, value: string, key = ''): string {
  return `<div class="fipe-stat"><span class="fipe-label">${label}</span><span class="fipe-value"${key ? ` data-k="${key}"` : ''}>${value}</span></div>`;
}

const percent = (fraction: number) => Number((fraction * 100).toFixed(2)).toLocaleString('pt-BR');
const reduceMotion = () => document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

function risksBlock(risks: Risk[]): string {
  if (risks.length === 0) return '';
  const chips = risks.map((r, i) => `<li class="fipe-risk ${r.level}" style="--i:${i}">${r.level === 'high' ? ICON.alert : ICON.info}${escapeHtml(r.label)}</li>`).join('');
  return `<div class="fipe-risks-wrap"><ul class="fipe-risks" aria-label="Alertas do lote">${chips}</ul><span class="fipe-maxbid-note">Palavras de risco no texto do lote. Confira no edital.</span></div>`;
}

/** True while there is no bid to compute with: none on the page and none being simulated. A R$ 0,00 bid is not a free car (#21). */
const lacksBid = (bid: number) => !(bid > 0);

function maxBidInner(r: CalculationResult, simulating: boolean): string {
  const goal = r.targetMargin > 0 ? `lucro de ${percent(r.targetMargin)}%` : 'sem prejuízo';
  const title = `<span class="fipe-label">Lance máximo (${goal})</span>`;
  if (r.maxBid <= 0) return `${title}<span class="fipe-value">Inviável</span><span class="fipe-maxbid-note">Os custos fixos superam a FIPE</span>`;
  if (lacksBid(r.bidValue)) return `${title}<span class="fipe-value">${brl.format(r.maxBid)}</span><span class="fipe-maxbid-note">Até onde ir neste lote. Confira o lance atual no site.</span>`;
  const gap = r.maxBid - r.bidValue;
  const which = simulating ? 'lance simulado' : 'lance atual';
  const note = gap >= 0 ? `Folga de ${brl.format(gap)} sobre o ${which}` : `${simulating ? 'Lance simulado' : 'Lance atual'} excede em ${brl.format(-gap)}`;
  return `${title}<span class="fipe-value">${brl.format(r.maxBid)}</span><span class="fipe-maxbid-note">${note}</span>`;
}

function breakdownHtml(r: CalculationResult): string {
  const discounted = r.fipeValue > 0 && r.resaleValue !== r.fipeValue;
  const noBid = lacksBid(r.bidValue);
  return `<div class="fipe-rows">${[
    discounted ? row(`Revenda estimada (FIPE −${percent(1 - r.resaleValue / r.fipeValue)}%):`, brl.format(r.resaleValue)) : '',
    row('Lance (Maior/Inicial):', noBid ? 'Não encontrado' : brl.format(r.bidValue)),
    row(`Comissão Leiloeiro (${percent(r.commissionRate)}%):`, noBid ? 'Depende do lance' : brl.format(r.commission)),
    row('Despesas Adm/Org/Dep:', brl.format(r.adminFee)),
    row('Despesas Logística:', brl.format(r.logisticsFee)),
    row('Custos Extras:', brl.format(r.extraCosts)),
    row('ATPV-e:', brl.format(r.atpvFee)),
    row('Guincho (Est.):', brl.format(r.towing)),
    r.ipvaFee > 0 ? row('IPVA (não pago):', brl.format(r.ipvaFee)) : '',
  ].join('')}${row(noBid ? 'Custos sem o lance' : 'Custo total', brl.format(r.totalCost), ' data-total')}</div>
  ${r.ipvaFee > 0 ? '<p class="fipe-maxbid-note">IPVA somado por você. Confira no edital se é do comprador: a regra de débitos muda de leilão para leilão.</p>' : ''}`;
}

/** Profit counts up from zero on the first paint; the final text is always set, even if frames never run. */
function countUp(el: HTMLElement, to: number, animate: boolean) {
  const token = String(to);
  el.dataset.v = token;
  const final = brl.format(to);
  if (!animate || reduceMotion()) { el.textContent = final; return; }
  const start = performance.now();
  const duration = 450;
  el.textContent = brl.format(0);
  const tick = (now: number) => {
    if (el.dataset.v !== token) return;
    const t = Math.min(1, (now - start) / duration);
    el.textContent = t >= 1 ? final : brl.format(to * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.setTimeout(() => { if (el.dataset.v === token) el.textContent = final; }, duration + 60);
}

function setCosts(container: HTMLElement, html: string) {
  const details = container.querySelector<HTMLElement>('.fipe-details');
  if (!details) return;
  if (details.innerHTML !== html) details.innerHTML = html;
  container.dataset.hasCosts = html ? 'true' : 'false';
  applyTabs(container);
}

function applyTabs(container: HTMLElement) {
  const open = container.dataset.tab ?? '';
  container.querySelectorAll<HTMLButtonElement>('.fipe-tab').forEach(tab => {
    const key = tab.dataset.tab!;
    const available = key !== 'costs' || container.dataset.hasCosts === 'true';
    tab.hidden = !available;
    const expanded = available && open === key;
    if (tab.getAttribute('aria-expanded') !== String(expanded)) tab.setAttribute('aria-expanded', String(expanded));
    const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
    if (panel && panel.hidden === expanded) panel.hidden = !expanded;
  });
  const bar = container.querySelector<HTMLElement>('.fipe-tabs');
  if (bar) bar.hidden = [...bar.querySelectorAll<HTMLElement>('.fipe-tab')].every(t => t.hidden);
}

/** Writes every number that depends on the bid. Used for the first paint and on each move of the simulator. */
function paint(container: HTMLElement, view: View, bid: number, animate: boolean): CalculationResult {
  const r = calculate(view.fipe?.value ?? 0, bid, view.settings, view.pageFees);
  const res = getResultsContainer(container);
  const k = (key: string) => res.querySelector<HTMLElement>(`[data-k="${key}"]`);
  const simulating = bid !== view.bid;
  setCosts(container, breakdownHtml(r));
  const cost = k('cost');
  if (cost) cost.textContent = brl.format(r.totalCost);
  if (!view.fipe) return r;

  const noBid = lacksBid(bid);
  res.classList.toggle('fipe-nobid', noBid);
  const s = dealScore(r, view.risks);
  const good = r.profit > 0;
  container.style.borderLeftColor = noBid ? '' : good ? COLOR_GOOD : COLOR_BAD;
  res.querySelector('.fipe-hero')?.classList.toggle('negative', !good);
  res.querySelector('.fipe-profit')?.classList.toggle('negative', !good);
  const profit = k('profit');
  if (profit) countUp(profit, r.profit, animate);
  const pct = k('pct');
  if (pct) { pct.textContent = `${good ? '▲' : '▼'} ${r.profitPercentage.toFixed(1).replace('.', ',')}%`; pct.classList.toggle('negative', !good); }
  const verdict = k('verdict');
  if (verdict) verdict.textContent = s.verdict;
  const score = res.querySelector<HTMLElement>('.fipe-score');
  if (score) {
    score.dataset.tone = s.tone;
    score.setAttribute('aria-label', `Nota do negócio ${s.score} de 100: ${s.verdict}`);
    score.querySelector<SVGElement>('.fipe-ring')?.style.setProperty('stroke-dashoffset', (RING * (1 - s.score / 100)).toFixed(1));
    const num = k('score');
    if (num) num.textContent = String(s.score);
  }

  const total = Math.max(r.resaleValue, r.totalCost) || 1;
  const width = (v: number) => `${Math.max(0, (v / total) * 100).toFixed(2)}%`;
  const seg = (name: string, v: number) => res.querySelector<HTMLElement>(`[data-seg="${name}"]`)?.style.setProperty('width', width(v));
  seg('bid', r.bidValue);
  seg('com', r.commission);
  seg('fix', r.totalCost - r.bidValue - r.commission);
  seg('profit', Math.max(0, r.profit));
  const mark = res.querySelector<HTMLElement>('.fipe-flow-mark');
  if (mark) { mark.hidden = good; mark.style.left = width(r.resaleValue); }
  const legend = k('flow-profit');
  if (legend) legend.textContent = good ? `Lucro ${brl.format(r.profit)}` : `Prejuízo ${brl.format(-r.profit)}`;

  const bidOut = k('bid');
  if (bidOut) bidOut.textContent = bidLabel(bid);
  res.querySelector<HTMLElement>('.fipe-sim')?.classList.toggle('active', simulating);
  const reset = res.querySelector<HTMLButtonElement>('.fipe-sim-reset');
  if (reset) reset.hidden = !simulating;
  const maxBox = res.querySelector<HTMLElement>('.fipe-maxbid');
  if (maxBox) {
    maxBox.innerHTML = maxBidInner(r, simulating);
    maxBox.classList.toggle('negative', r.maxBid <= 0 || r.maxBid < r.bidValue);
  }
  return r;
}

const bidLabel = (bid: number) => lacksBid(bid) ? 'Arraste para simular um lance' : brl.format(bid);

function simulatorHtml(r: CalculationResult): string {
  const range = bidRange(r.bidValue, r.maxBid);
  const at = (v: number) => `${Math.min(100, Math.max(0, ((v - range.min) / (range.max - range.min)) * 100)).toFixed(2)}%`;
  return `
    <div class="fipe-sim">
      <div class="fipe-sim-head">
        <span class="fipe-label">Simulador de lance</span>
        <button type="button" class="fipe-sim-reset" hidden>↺ ${lacksBid(r.bidValue) ? 'Limpar' : 'Voltar ao atual'}</button>
      </div>
      <output class="fipe-sim-bid" data-k="bid">${bidLabel(r.bidValue)}</output>
      <div class="fipe-sim-track" style="--ok:${r.maxBid > 0 ? at(r.maxBid) : '0%'};--cur:${at(r.bidValue)}">
        <i class="fipe-sim-zone" aria-hidden="true"></i>${lacksBid(r.bidValue) ? '' : '<i class="fipe-sim-curmark" aria-hidden="true"></i>'}${r.maxBid > 0 ? '<i class="fipe-sim-maxmark" aria-hidden="true"></i>' : ''}
        <input type="range" class="fipe-sim-range" min="${range.min}" max="${range.max}" step="${range.step}" value="${r.bidValue}" aria-label="Simular valor do lance" aria-valuetext="${bidLabel(r.bidValue)}" />
      </div>
      <div class="fipe-sim-scale"><span>${brl.format(range.min)}</span>${r.maxBid > 0 ? `<span class="fipe-sim-maxlabel">▲ máx. ${brl.format(r.maxBid)}</span>` : ''}<span>${brl.format(range.max)}</span></div>
    </div>`;
}

function updateResults(container: HTMLElement, view: View) {
  const resultsEl = getResultsContainer(container);
  views.set(container, view);
  const { fipe, risks } = view;
  const first = calculate(fipe?.value ?? 0, view.bid, view.settings, view.pageFees);

  if (!fipe) {
    container.style.borderLeftColor = '';
    resultsEl.innerHTML = `${risksBlock(risks)}<div class="fipe-stats">${lacksBid(view.bid)
      ? `${stat('Lance', 'Não encontrado')}${stat('Custos sem o lance', brl.format(first.totalCost), 'cost')}`
      : `${stat('Lance', brl.format(first.bidValue))}${stat('Custo Total', brl.format(first.totalCost), 'cost')}`}</div>`;
    paint(container, view, view.bid, false);
    return;
  }

  const discounted = first.resaleValue !== first.fipeValue;
  resultsEl.innerHTML = `
    <p class="fipe-model-line"><span class="fipe-fipe-model">${escapeHtml(fipe.model)} · ${escapeHtml(fipe.reference)}${fipe.approximate ? ' · <span class="fipe-approx" title="A versão exata não foi identificada. Confira em Selecionar veículo.">aproximado</span>' : ''}</span></p>
    ${lacksBid(view.bid) ? alertHtml(ICON.notFound, 'Lance não encontrado nesta página', `Sem o lance não dá para estimar o lucro.${first.maxBid > 0 ? ' Use o lance máximo como teto ou simule um valor.' : ''}`) : ''}
    <div class="fipe-hero">
      <div class="fipe-score" role="img">
        <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="fipe-ring-bg" cx="50" cy="50" r="42"/><circle class="fipe-ring" cx="50" cy="50" r="42" stroke-dasharray="${RING.toFixed(1)}"/></svg>
        <span class="fipe-score-num" data-k="score" aria-hidden="true"></span><span class="fipe-score-cap" aria-hidden="true">nota</span>
      </div>
      <div class="fipe-hero-main">
        <span class="fipe-label">Lucro Estimado</span>
        <div class="fipe-profit"><span class="fipe-value" data-k="profit"></span></div>
        <div class="fipe-hero-tags"><span class="fipe-badge" data-k="pct"></span><span class="fipe-verdict" data-k="verdict"></span></div>
      </div>
    </div>
    ${risksBlock(risks)}
    <div class="fipe-stats">
      ${stat('Valor FIPE', brl.format(fipe.value))}
      ${discounted ? stat(`Revenda (−${percent(1 - first.resaleValue / first.fipeValue)}%)`, brl.format(first.resaleValue)) : ''}
      ${stat('Custo Total', brl.format(first.totalCost), 'cost')}
    </div>
    <div class="fipe-flow">
      <div class="fipe-flow-head"><span>Para onde vai a revenda</span><span>${brl.format(first.resaleValue)}</span></div>
      <div class="fipe-flow-bar" aria-hidden="true"><i data-seg="bid"></i><i data-seg="com"></i><i data-seg="fix"></i><i data-seg="profit"></i><b class="fipe-flow-mark" hidden></b></div>
      <div class="fipe-flow-legend"><span class="bid">Lance</span><span class="com">Comissão</span><span class="fix">Taxas fixas</span><span class="profit" data-k="flow-profit"></span></div>
    </div>
    ${simulatorHtml(first)}
    <div class="fipe-maxbid"></div>`;
  paint(container, view, view.bid, true);

  const range = resultsEl.querySelector<HTMLInputElement>('.fipe-sim-range');
  range?.addEventListener('input', () => {
    const bid = Number(range.value);
    range.setAttribute('aria-valuetext', bidLabel(bid));
    paint(container, view, bid, false);
  });
  resultsEl.querySelector<HTMLButtonElement>('.fipe-sim-reset')?.addEventListener('click', () => {
    if (range) { range.value = String(view.bid); range.setAttribute('aria-valuetext', bidLabel(view.bid)); }
    paint(container, view, view.bid, false);
    range?.focus();
  });
}

function alertHtml(icon: string, title: string, body = '', actions = '', tone = 'warn'): string {
  return `<div class="fipe-alert ${tone}" role="status">${icon}<div class="fipe-alert-text"><span class="fipe-not-found">${escapeHtml(title)}</span>${body ? `<span class="fipe-alert-sub">${escapeHtml(body)}</span>` : ''}</div>${actions ? `<div class="fipe-alert-actions">${actions}</div>` : ''}</div>`;
}

function showMessage(container: HTMLElement, message: string) {
  getResultsContainer(container).innerHTML = alertHtml(ICON.notFound, message);
  setCosts(container, '');
}

function showInvalidatedNotice(container: HTMLElement) {
  container.dataset.state = 'invalidated';
  container.style.borderLeftColor = '';
  setCosts(container, '');
  getResultsContainer(container).innerHTML = alertHtml(LOGO, 'Recarregue a página para continuar usando a extensão', 'Uma nova versão foi instalada.',
    '<button type="button" class="fipe-reload-btn fipe-retry fipe-btn-primary">Recarregar página</button>', 'info');
  container.querySelector<HTMLButtonElement>('.fipe-reload-btn')?.addEventListener('click', () => {
    window.location.reload();
  });
}

function showLoading(container: HTMLElement) {
  setCosts(container, '');
  getResultsContainer(container).innerHTML = `
    <div class="fipe-loading" role="status">
      <div class="fipe-loading-head"><span class="fipe-spinner" aria-hidden="true"><i></i></span><span class="fipe-label">Consultando FIPE...</span></div>
      <div class="fipe-skeleton" aria-hidden="true"><i class="tall"></i><i></i><i class="short"></i></div>
    </div>`;
}

function reportRadar(container: HTMLElement, ctx: LotContext, data: { fipe: boolean; profit: number | null; score: number | null; risks: Risk[] } | null) {
  if (container.id) return; // the detail page has one lot: nothing to compare
  if (data) {
    const parsed = parseLot(ctx);
    radarEntries.set(container, { container, card: ctx.scope as HTMLElement, title: parsed ? `${parsed.brand} ${parsed.model}` : ctx.description, fipe: data.fipe, profit: data.profit, score: data.score, high: data.risks.filter(r => r.level === 'high').length });
  } else radarEntries.delete(container);
  scheduleRadar();
}

const radarEntries = new Map<HTMLElement, RadarEntry>();
let radarTimer: number | null = null;
function scheduleRadar() {
  if (radarTimer !== null) window.clearTimeout(radarTimer);
  radarTimer = window.setTimeout(() => {
    radarTimer = null;
    for (const c of [...radarEntries.keys()]) if (!c.isConnected) radarEntries.delete(c);
    updateRadar([...radarEntries.values()]);
  }, 120);
}

/** At most LOOKUP_SLOTS lots query the FIPE at once; the others wait their turn instead of firing in a burst. */
const LOOKUP_SLOTS = 3;
let lookupsRunning = 0;
const lookupQueue: (() => void)[] = [];
async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (lookupsRunning >= LOOKUP_SLOTS) await new Promise<void>(resolve => lookupQueue.push(resolve));
  lookupsRunning++;
  try {
    return await task();
  } finally {
    lookupsRunning--;
    lookupQueue.shift()?.();
  }
}

/** The lot's own page: this page on a detail page, the card's link to the lot on a listing. */
function lotUrl(container: HTMLElement, ctx: LotContext): string {
  if (container.id === DETAIL_PANEL_ID) return window.location.href;
  const pattern = SITE?.lotLink ?? /LoteDetalhes/i;
  const scope = ctx.scope as Element;
  const own = scope.closest?.('a[href]') as HTMLAnchorElement | null;
  const links = [...(own ? [own] : []), ...scope.querySelectorAll<HTMLAnchorElement>('a[href]')];
  return links.find(a => pattern.test(a.href))?.href ?? '';
}

/** Lots the buyer follows get their bid checked against the target and the maximum (see src/bid_alerts.ts). */
async function reportBid(container: HTMLElement, ctx: LotContext, bid: number, maxBid: number) {
  const url = lotUrl(container, ctx);
  const store = url ? LotStore.fromChrome() : null;
  if (!store || bid <= 0) return;
  const key = lotKey(url);
  const record = await store.get(key, url, ctx.description);
  if (!LotStore.followed(record)) return;
  const report: BidReport = { type: 'astral-bid', key, title: record.title || ctx.description, url, bid, maxBid, target: record.target };
  try { await chrome.runtime.sendMessage(report); } catch { /* background asleep or extension reloaded */ }
}

interface Outcome { results: CalculationResult | null; score?: number; verdict?: string; fipeModel?: string }
const outcomes = new WeakMap<HTMLElement, Outcome>();

async function renderEvaluation(container: HTMLElement, ctx: LotContext, override?: Selection) {
  if (isContextInvalidated()) {
    showInvalidatedNotice(container);
    return;
  }

  const picked = override ?? overrides.get(container);
  const parsed = picked ? null : parseLot(ctx);
  container.style.borderLeftColor = '';

  if (!picked && !parsed) {
    container.dataset.state = 'error';
    showMessage(container, 'Não foi possível interpretar o veículo');
    reportRadar(container, ctx, null);
    return;
  }

  const run = String(Number(container.dataset.run ?? '0') + 1);
  container.dataset.run = run;
  container.dataset.state = 'loading';
  showLoading(container);

  const bidValue = parseCurrency(ctx.bidText);
  const [settings, token] = await Promise.all([getSettings(SITE?.id), getToken()]);
  const pageFees = extractFeesFromPage(ctx.root, ctx.scope);
  const risks = detectRisks(textBlocks(ctx.scope));
  const base: View = { fipe: null, risks, settings, pageFees, bid: bidValue };
  notes.get(container)?.setMaxBid(null);

  const pick = `<button type="button" class="fipe-alert-pick fipe-btn-primary">${ICON.search}Selecionar veículo</button>`;
  const bindPick = () => container.querySelector<HTMLButtonElement>('.fipe-alert-pick')?.addEventListener('click', () => openManual(container));

  outcomes.set(container, { results: null });

  try {
    const fipeData = await limited(() => picked
      ? FipeService.getPriceByCode(categoryOf(picked.categoryKey), picked.brandCode, picked.modelCode, picked.yearCode, token || undefined)
      : FipeService.getPrice(parsed!.brand, parsed!.model, parsed!.modelYear, token || undefined));
    if (container.dataset.run !== run) return; // superseded by a newer render

    // A price we cannot read must not become "FIPE R$ 0,00" and a huge fake loss (#21).
    const fipeValue = fipeData ? parseCurrency(fipeData.price) : 0;
    if (!fipeData || !(fipeValue > 0)) {
      container.dataset.state = 'notfound';
      updateResults(container, base);
      outcomes.set(container, { results: calculate(0, bidValue, settings, pageFees) });
      const what = parsed ? `${parsed.brand} ${parsed.model} (${parsed.modelYear})` : 'o veículo escolhido';
      getResultsContainer(container).insertAdjacentHTML('afterbegin', fipeData
        ? alertHtml(ICON.notFound, `A FIPE devolveu um preço ilegível para ${what}`, 'Escolha o veículo de novo ou tente mais tarde.', pick)
        : alertHtml(ICON.notFound, `FIPE não encontrada para ${what}`, 'Escolha o veículo uma vez; a escolha fica guardada para este lote.', pick));
      bindPick();
      reportRadar(container, ctx, { fipe: false, profit: null, score: null, risks });
      return;
    }

    const view: View = { ...base, fipe: { value: fipeValue, model: fipeData.model, reference: fipeData.referenceMonth, approximate: 'approximate' in fipeData ? fipeData.approximate === true : false } };
    updateResults(container, view);
    const results = calculate(fipeValue, bidValue, settings, pageFees);
    const lotNotes = notes.get(container);
    lotNotes?.setMaxBid(results.maxBid);
    if (lacksBid(bidValue)) {
      // The maximum bid still holds, but profit, score and the saved numbers would describe a car bought for nothing.
      outcomes.set(container, { results, fipeModel: fipeData.model });
      container.dataset.state = 'nobid';
      reportRadar(container, ctx, { fipe: true, profit: null, score: null, risks });
      return;
    }
    const deal = dealScore(results, risks);
    outcomes.set(container, { results, score: deal.score, verdict: deal.verdict, fipeModel: fipeData.model });
    lotNotes?.setSnapshot({ fipe: fipeValue, bid: bidValue, maxBid: results.maxBid, profit: results.profit, site: SITE?.id ?? '', at: Date.now() });
    container.dataset.state = 'done';
    reportRadar(container, ctx, { fipe: true, profit: results.profit, score: deal.score, risks });
    void reportBid(container, ctx, bidValue, results.maxBid);
  } catch (e) {
    if (container.dataset.run !== run) return;
    container.dataset.state = 'error';
    updateResults(container, base);
    const limited = e instanceof FipeError && e.kind === 'rate-limit';
    const known = fipeErrorMessage(e);
    const retry = `<button type="button" class="fipe-retry">${ICON.refresh}Tentar novamente</button>`;
    getResultsContainer(container).insertAdjacentHTML('afterbegin', limited
      ? alertHtml(ICON.clock, known!, 'Lotes já consultados continuam usando a cópia guardada.', retry)
      : alertHtml(ICON.offline, known ?? 'Não foi possível consultar a FIPE. Verifique sua conexão.', '', retry, 'bad'));
    container.querySelector<HTMLButtonElement>('.fipe-retry')?.addEventListener('click', () => {
      void FipeService.retryNow().then(() => renderEvaluation(container, ctx, override));
    });
    reportRadar(container, ctx, { fipe: false, profit: null, score: null, risks });
  }
}

function openManual(container: HTMLElement) {
  const ctx = contexts.get(container);
  if (!ctx) return;
  void getSettings(SITE?.id).then(settings => {
    const input = { detected: parseLot(ctx), initial: overrides.get(container), ipvaFee: settings.ipvaFee };
    showVehiclePicker(input, async (picked, ipvaFee) => {
      overrides.set(container, picked);
      const url = lotUrl(container, ctx);
      if (url) void LotStore.fromChrome()?.savePick(url, ctx.description, picked);
      await setIpvaFee(ipvaFee);
      await renderEvaluation(container, ctx, picked);
    });
  });
}

let toggleTimer: number | null = null;

function buildControls(container: HTMLElement) {
  const controls = container.querySelector<HTMLElement>('.fipe-controls');
  if (!controls || controls.childElementCount > 0) return;
  const uid = container.id || `fipe-lot-${++lotSeq}`;

  controls.innerHTML = `
    <span class="fipe-logo">${LOGO}</span>
    <div class="fipe-brand"><span class="fipe-brand-name">Astral Comet</span><span class="fipe-brand-sub">FIPE e lucro do lote</span></div>
    <span class="fipe-best" hidden>★ Melhor do leilão</span>
    <label class="fipe-toggle" title="Consulta automática">
      <input type="checkbox" class="fipe-auto-toggle" role="switch" aria-label="Consulta automática" />
      <span class="fipe-switch" aria-hidden="true"></span><span class="fipe-toggle-text">Auto</span>
    </label>`;
  const toggle = controls.querySelector<HTMLInputElement>('.fipe-auto-toggle')!;
  toggle.addEventListener('change', () => {
    if (toggleTimer !== null) window.clearTimeout(toggleTimer);
    toggleTimer = window.setTimeout(() => {
      toggleTimer = null;
      void setStored({ [AUTO_LOOKUP_KEY]: toggle.checked });
    }, 500);
  });

  const lotPanel = notes.get(container)?.panel;
  const tabs = document.createElement('div');
  tabs.className = 'fipe-tabs';
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Painéis do lote');
  tabs.innerHTML = `<button type="button" class="fipe-tab" data-tab="costs" aria-expanded="false" aria-controls="${uid}-costs">Detalhamento dos custos${ICON.chevron}</button>${lotPanel
    ? `<button type="button" class="fipe-tab" data-tab="lot" aria-expanded="false" aria-controls="${lotPanel.id}">Meu lote <span class="fipe-tab-count">(${container.dataset.lotCount ?? '0/6'})</span>${ICON.chevron}</button>` : ''}`;
  const details = document.createElement('div');
  details.className = 'fipe-details fipe-panel';
  details.id = `${uid}-costs`;
  details.hidden = true;
  getResultsContainer(container).after(tabs, details);
  tabs.addEventListener('click', (event) => {
    const tab = (event.target as Element).closest<HTMLButtonElement>('.fipe-tab');
    if (!tab) return;
    container.dataset.tab = container.dataset.tab === tab.dataset.tab ? '' : tab.dataset.tab!;
    applyTabs(container);
  });

  const foot = document.createElement('div');
  foot.className = 'fipe-foot';
  foot.innerHTML = `<button type="button" class="fipe-manual-btn">${ICON.search}Selecionar veículo</button>
    <button type="button" class="fipe-copy-btn">${ICON.copy}Copiar resumo</button>
    <button type="button" class="fipe-report-btn" title="Abre uma issue no GitHub com o que a extensão leu deste lote. Você revisa antes de enviar.">A leitura saiu errada?</button>
    <span class="fipe-copy-status" role="status"></span>`;
  foot.querySelector('.fipe-manual-btn')!.addEventListener('click', () => openManual(container));
  foot.querySelector('.fipe-copy-btn')!.addEventListener('click', () => void copySummary(container, foot));
  foot.querySelector('.fipe-report-btn')!.addEventListener('click', () => reportReading(container));
  container.append(foot);
  applyTabs(container);
}
let lotSeq = 0;

/** "Copiar resumo": the lot's numbers as plain text for a chat (src/share.ts). */
async function copySummary(container: HTMLElement, foot: HTMLElement) {
  const ctx = contexts.get(container);
  const out = outcomes.get(container);
  const status = foot.querySelector<HTMLElement>('.fipe-copy-status');
  const say = (text: string) => { if (status) { status.textContent = text; window.setTimeout(() => { if (status.textContent === text) status.textContent = ''; }, 2500); } };
  if (!ctx || !out?.results) { say('Aguarde a consulta terminar.'); return; }
  const r = out.results;
  const view = views.get(container);
  const text = lotSummary({
    title: ctx.description, url: lotUrl(container, ctx), fipe: r.fipeValue > 0 ? r.fipeValue : null, fipeModel: out.fipeModel,
    bid: lacksBid(r.bidValue) ? null : r.bidValue, totalCost: r.totalCost, profit: r.profit, maxBid: r.maxBid, score: out.score, verdict: out.verdict,
    risks: (view?.risks ?? []).map(x => x.label),
  });
  say(await writeClipboard(text) ? 'Resumo copiado' : 'Não deu para copiar');
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older pages or a denied permission: the classic selection copy still works inside a click.
    const area = document.createElement('textarea');
    area.value = text;
    area.className = 'fipe-helper-container';
    area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/** "A leitura saiu errada?": a prefilled GitHub issue with what the card read. Nothing is sent until the buyer submits it there. */
function reportReading(container: HTMLElement) {
  const ctx = contexts.get(container);
  if (!ctx) return;
  const parsed = parseLot(ctx);
  const ua = navigator.userAgent;
  const url = reportIssueUrl({
    host: window.location.hostname, url: lotUrl(container, ctx) || window.location.href,
    version: globalThis.chrome?.runtime?.getManifest?.().version ?? '?',
    browser: /Firefox\//.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : 'Chrome',
    description: ctx.description, vehicle: parsed ? `${parsed.brand} ${parsed.model} ${parsed.modelYear}` : null,
    bidText: ctx.bidText, bidValue: parseCurrency(ctx.bidText), pageFees: views.get(container)?.pageFees ?? {},
    fipeModel: outcomes.get(container)?.fipeModel, state: container.dataset.state ?? '',
  });
  window.open(url, '_blank', 'noopener');
}

function setLotProgress(container: HTMLElement, done: number, total: number) {
  container.dataset.lotCount = `${done}/${total}`;
  const count = container.querySelector('.fipe-tab-count');
  if (count) count.textContent = `(${done}/${total})`;
}

async function renderWithMode(container: HTMLElement, ctx: LotContext) {
  if (isContextInvalidated()) {
    showInvalidatedNotice(container);
    return;
  }

  const auto = await getAutoLookupEnabled();
  const sig = `${ctx.description}|${ctx.bidText}|${auto}`;
  contexts.set(container, ctx);

  if (container.dataset.sig === sig) return; // nothing changed since last render
  container.dataset.sig = sig;
  if (container.dataset.desc !== ctx.description) {
    overrides.delete(container);
    container.dataset.desc = ctx.description;
  }

  buildControls(container);
  const toggle = container.querySelector<HTMLInputElement>('.fipe-auto-toggle');
  if (toggle) toggle.checked = auto;

  if (auto && !overrides.has(container)) {
    // The vehicle chosen for this lot on an earlier visit.
    const url = lotUrl(container, ctx);
    const saved = url ? (await LotStore.fromChrome()?.get(lotKey(url), url, ctx.description))?.pick : undefined;
    if (container.dataset.sig !== sig) return; // the page changed meanwhile; the newer render takes over
    if (saved && !overrides.has(container)) overrides.set(container, saved);
  }

  if (auto || overrides.has(container)) {
    await renderEvaluation(container, ctx);
    return;
  }

  container.dataset.run = String(Number(container.dataset.run ?? '0') + 1);
  container.dataset.state = 'manual';
  outcomes.delete(container);
  container.style.borderLeftColor = '';
  setCosts(container, '');
  reportRadar(container, ctx, null);
  const parsed = parseLot(ctx);
  const resultsEl = getResultsContainer(container);
  resultsEl.innerHTML = `
    <div class="fipe-manual-state">
      <span class="fipe-label">Modo manual</span>
      <span class="fipe-value">${parsed ? escapeHtml(`${parsed.brand} / ${parsed.model} (${parsed.modelYear})`) : 'Nenhum veículo detectado'}</span>
      <span class="fipe-maxbid-note">Consulta automática desligada: nada é gasto da cota até você pedir.</span>
      <div class="fipe-manual-actions">
        ${parsed ? '<button type="button" class="fipe-manual-once fipe-btn-primary">Consultar este lote</button>' : ''}
        <button type="button" class="fipe-manual-open">Abrir seleção</button>
      </div>
    </div>
  `;
  resultsEl.querySelector<HTMLButtonElement>('.fipe-manual-open')?.addEventListener('click', () => openManual(container));
  resultsEl.querySelector<HTMLButtonElement>('.fipe-manual-once')?.addEventListener('click', () => void renderEvaluation(container, ctx));
}

/** Freitas: its card classes and "LoteDetalhes" links, as the extension has always read them. */
function findFreitasCards(): HTMLElement[] {
  const cards = new Set<HTMLElement>();

  document
    .querySelectorAll('.cardlote, .cardLote, [class*="cardLote"], [class*="card-lote"], a[href*="LoteDetalhes"]')
    .forEach(element => {
      if (element.closest('.fipe-helper-container')) return;
      const host = element instanceof HTMLAnchorElement
        ? element.closest('.card, article, li, [class*="card"], [class*="col-"]')
        : element;

      if (!(host instanceof HTMLElement)) return;
      if (!findDescriptionElement(host) || countDescriptions(host) > 1) return; // wrappers holding many lots are not cards
      cards.add(host);
    });

  // Class names such as "cardLote-descVeic" also match, so keep only the outermost card.
  return [...cards].filter(card => ![...cards].some(other => other !== card && other.contains(card)));
}

const STOP = new Set(['BODY', 'MAIN', 'HTML']);

/**
 * Any other site: find every element that reads like a vehicle title with the first title selector that finds any,
 * then climb from each title to the largest ancestor holding no other title. That ancestor is the lot's card,
 * whatever the site calls it. Titles inside a link-to-lot or a known card class are preferred.
 */
function findGenericCards(): { card: HTMLElement; title: HTMLElement }[] {
  for (const selector of DESCRIPTION_SELECTORS) {
    if (selector === 'h1') continue; // one per page: a detail page's title, not a listing
    const titles = [...document.querySelectorAll<HTMLElement>(selector)]
      .filter(el => !el.closest(OWN_UI) && isVisible(el) && isVehicleText(getTextContent(el)))
      .filter((el, _, all) => !all.some(other => other !== el && el.contains(other))); // innermost only
    if (titles.length < 2) continue;
    const holdsOther = (node: Element, self: HTMLElement) => titles.some(t => t !== self && node.contains(t));
    return titles.map(title => {
      let card: HTMLElement = title;
      while (card.parentElement && !STOP.has(card.parentElement.tagName) && !holdsOther(card.parentElement, title)) card = card.parentElement;
      return { card, title };
    }).filter(({ card, title }) => card !== title); // a title with no card of its own (a table of titles) gets no panel
  }
  return [];
}

/** Keeps our panel's clicks from following the card's link on sites where the whole card is an <a>. */
function guardLinkClicks(container: HTMLElement) {
  if (container.dataset.guard || !container.closest('a')) return;
  container.dataset.guard = 'true';
  container.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!(e.target as Element).closest('label, input, select, textarea')) e.preventDefault();
  });
}

async function processLot(card: HTMLElement, title?: HTMLElement) {
  const descriptionElement = title ?? findDescriptionElement(card);
  if (!descriptionElement) return;

  const description = getTextContent(descriptionElement);
  const bidText = findBidText(card);
  const insertionTarget =
    card.querySelector<HTMLElement>('.cardLote-lance')?.parentElement ||
    card.querySelector<HTMLElement>('[class*="lance"]')?.parentElement ||
    card;

  const container = ensureContainer(card, (IS_FREITAS ? insertionTarget : card) as HTMLElement);
  guardLinkClicks(container);
  await renderWithMode(container, { root: card, scope: card, description, bidText });
}

function isDetailPage(): boolean {
  return (SITE?.detail ?? /LoteDetalhes/i).test(window.location.href);
}

/** Detail page title: the h1 first (one per page), then the site's title selectors. */
function findDetailTitle(): HTMLElement | null {
  // The year may sit in a details list next to the title ("Ano/Modelo: 2008/2009"), so read it with its surroundings.
  const h1 = [...document.querySelectorAll<HTMLElement>('h1')].find(el => !el.closest(OWN_UI) &&
    (isVehicleText(getTextContent(el)) || parseVehicle(getTextContent(el), pageText(el.parentElement ?? el).slice(0, 3000)) !== null));
  return IS_FREITAS ? findDescriptionElement(document) : h1 ?? findDescriptionElement(document);
}

async function processDetailPage() {
  const descriptionElement = findDetailTitle();
  if (!descriptionElement) return;

  const description = getTextContent(descriptionElement);
  const bidText = findBidText(document);
  const host =
    descriptionElement.closest('.col-md-8') ||
    descriptionElement.closest('.card') ||
    document.querySelector('main') ||
    document.body;

  if (!(host instanceof HTMLElement)) return;

  const insertionTarget = IS_FREITAS
    ? descriptionElement.closest('.card') || descriptionElement.parentElement || host
    : descriptionElement.parentElement || host;

  const container = ensureContainer(host, insertionTarget as HTMLElement, DETAIL_PANEL_ID);
  if (IS_FREITAS) {
    if (container.parentElement !== insertionTarget) insertionTarget.prepend(container);
  } else if (descriptionElement.nextElementSibling !== container) {
    descriptionElement.after(container); // right under the title, where the buyer is looking
  }

  if (!notes.has(container)) {
    const store = LotStore.fromChrome();
    if (store) notes.set(container, mountLotNotes(container, store, window.location.href, description, (done, total) => setLotProgress(container, done, total)));
  }
  // A page-wide host would pull menus and other lots into the red-flag scan; narrow it to the description's own block.
  const scope = host === document.body || host.tagName === 'MAIN' ? (descriptionElement.parentElement ?? host) : host;
  await renderWithMode(container, { root: document, scope, description, bidText });
}

/**
 * Listing cards are evaluated when they come within about a screen of the viewport, not all at once on load:
 * a long auction list would otherwise spend a good part of the daily FIPE quota on lots nobody scrolls to (#18).
 * Once a card was near, every rescan processes it right away.
 */
const nearCards = new WeakSet<Element>();
const pendingCards = new WeakMap<Element, () => void>();
const nearObserver = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      nearObserver!.unobserve(entry.target);
      nearCards.add(entry.target);
      const run = pendingCards.get(entry.target);
      pendingCards.delete(entry.target);
      run?.();
    }
  }, { rootMargin: '100% 0px 100% 0px' })
  : null;

function whenNear(card: HTMLElement, run: () => Promise<void>) {
  if (!nearObserver || nearCards.has(card)) { void run(); return; }
  if (!pendingCards.has(card)) nearObserver.observe(card);
  pendingCards.set(card, () => void run()); // the latest title/bid wins
}

/** Quiet time that groups a burst of page changes into one scan. */
const SCAN_QUIET_MS = 150;
/** Longest a scan may be put off: a clock that ticks faster than SCAN_QUIET_MS would otherwise hold it back forever. */
const SCAN_MAX_WAIT_MS = 1000;
let scanTimer: number | null = null;
let scanDue = 0;

function scanPage() {
  const now = performance.now();
  if (scanTimer !== null) window.clearTimeout(scanTimer);
  else scanDue = now + SCAN_MAX_WAIT_MS;

  scanTimer = window.setTimeout(() => {
    scanTimer = null;
    if (isDetailPage()) {
      void processDetailPage();
      return;
    }

    if (IS_FREITAS || !SITE) {
      for (const card of findFreitasCards()) whenNear(card, () => processLot(card));
      return;
    }

    const lots = findGenericCards();
    if (lots.length >= 2) {
      for (const { card, title } of lots) whenNear(card, () => processLot(card, title));
    } else if (!document.querySelector('.fipe-helper-container[data-role="lot"]:not(#' + DETAIL_PANEL_ID + ')')) {
      // Sites whose lot URL we do not know: one vehicle heading and no listing means a lot page.
      void processDetailPage();
    }
  }, Math.max(0, Math.min(SCAN_QUIET_MS, scanDue - now)));
}

/** True when a mutation was caused by the extension's own UI (which would otherwise re-trigger scans forever). */
function isOwnMutation(m: MutationRecord): boolean {
  const target = m.target instanceof Element ? m.target : m.target.parentElement;
  if (target?.closest(OWN_UI)) return true;
  const added = [...m.addedNodes, ...m.removedNodes];
  return added.length > 0 && added.every(n =>
    n instanceof Element && (n.matches(OWN_UI) || n.closest(OWN_UI)));
}

function rescanAll() {
  document.querySelectorAll<HTMLElement>('.fipe-helper-container').forEach(c => { delete c.dataset.sig; });
  scanPage();
}

if (window.self === window.top) {
  const start = async () => {
    if (SITE && !(await isSiteEnabled(SITE.id))) {
      // Switched off in the popup: stay idle, but wake up if it is switched back on.
      globalThis.chrome?.storage?.onChanged?.addListener(function wake(changes, area) {
        if (area === 'sync' && changes.disabledSites) { globalThis.chrome.storage.onChanged.removeListener(wake); void start(); }
      });
      return;
    }

    scanPage();

    const observer = new MutationObserver((mutations) => {
      if (mutations.some(m => !isOwnMutation(m))) {
        scanPage();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    // Re-render when settings (or the auto-lookup toggle) change in the popup or another tab.
    globalThis.chrome?.storage?.onChanged?.addListener(function onChange(changes, area) {
      if (area !== 'sync' || !Object.keys(changes).some(affectsCard)) return;
      const disabled = changes.disabledSites?.newValue;
      if (SITE && Array.isArray(disabled) && disabled.includes(SITE.id)) {
        // Switched off in the popup: take our UI off the page and go idle until switched back on.
        observer.disconnect();
        globalThis.chrome.storage.onChanged.removeListener(onChange);
        document.querySelectorAll(OWN_UI).forEach(el => el.remove());
        void start();
        return;
      }
      rescanAll();
    });
  };

  if (document.body) {
    void start();
  } else {
    document.addEventListener('DOMContentLoaded', () => void start(), { once: true });
  }
}
