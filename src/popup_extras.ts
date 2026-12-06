import { CHECKLIST, LotStore, safeLotUrl } from './lot_store';
import { chromeBackend, readUsage } from './persistent_cache';
import { cleanSiteFees, DISABLED_SITES_KEY, exportBackup, getDisabledSites, getToken, parseBackup, setStored, SITE_FEES_KEY } from './settings';
import { storageGet } from './storage';
import { SITES } from './sites';
import { applyUpdate, checkForUpdate, currentVersion, getUpdatePrefs, setUpdatePrefs, showBadge, UpdateStatus } from './update_check';

// Documented FIPE v2 daily limits (fipe.api.br): 500 unauthenticated, 1.000 with the free token.
export const DAILY_LIMIT = { anon: 500, token: 1000 };
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** "Consultas hoje" meter: what this extension sent, so the buyer knows when a token is worth getting. */
export async function renderQuota(): Promise<void> {
  const backend = chromeBackend();
  const text = document.getElementById('quotaText');
  const fill = document.getElementById('quotaFill');
  const hint = document.getElementById('quotaHint');
  if (!backend || !text || !fill || !hint) return;

  const [usage, token] = await Promise.all([readUsage(backend), getToken()]);
  const used = token ? usage.token : usage.anon;
  const limit = token ? DAILY_LIMIT.token : DAILY_LIMIT.anon;
  const ratio = Math.min(used / limit, 1);
  text.textContent = `Consultas hoje: ${used} de ${limit} (aprox.)`;
  fill.style.setProperty('--p', ratio.toFixed(3));
  fill.classList.toggle('high', ratio >= 0.8);
  const pct = document.getElementById('quotaPct');
  if (pct) pct.textContent = `${Math.round(ratio * 100)}%`;
  hint.textContent = ratio >= 0.8 && !token
    ? 'Perto do limite. Cadastre um token gratuito em fipe.api.br para dobrar a cota.'
    : 'Contagem desta extensão; respostas já guardadas não gastam cota.';
}

/** Favorite lots saved from the lot page, with the buyer's target bid. */
export async function renderFavorites(): Promise<void> {
  const store = LotStore.fromChrome();
  const list = document.getElementById('favList');
  const empty = document.getElementById('favEmpty');
  if (!store || !list || !empty) return;

  const favorites = await store.favorites();
  list.replaceChildren(...favorites.map(fav => {
    const item = document.createElement('li');
    const href = safeLotUrl(fav.url);
    const title = document.createElement(href ? 'a' : 'span');
    title.textContent = fav.title || 'Lote sem título';
    if (title instanceof HTMLAnchorElement && href) { title.href = href; title.target = '_blank'; title.rel = 'noopener noreferrer'; }
    const meta = document.createElement('span');
    meta.className = 'meta';
    const checked = `${fav.checks.length}/${CHECKLIST.length} itens do checklist`;
    meta.textContent = fav.target ? `Alvo ${brl.format(fav.target)} · ${checked}` : checked;
    const bar = document.createElement('span');
    bar.className = 'bar';
    bar.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('i');
    fill.style.width = `${Math.round((fav.checks.length / CHECKLIST.length) * 100)}%`;
    fill.classList.toggle('full', fav.checks.length === CHECKLIST.length);
    bar.append(fill);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remover';
    remove.setAttribute('aria-label', `Remover dos favoritos: ${title.textContent}`);
    remove.addEventListener('click', () => { void store.unfavorite(fav.key).then(renderFavorites); });
    item.append(title, meta, bar, remove);
    return item;
  }));
  empty.hidden = favorites.length > 0;
  const count = document.getElementById('favCount');
  if (count) count.textContent = favorites.length ? `· ${favorites.length}` : '';
}

const isFirefox = () => /firefox/i.test(navigator.userAgent);
let lastStatus: UpdateStatus | null = null;

function showUpdate(s: UpdateStatus | null) {
  lastStatus = s;
  const banner = document.getElementById('updateBanner');
  const title = document.getElementById('updateTitle');
  const how = document.getElementById('updateHow');
  const link = document.getElementById('updateLink') as HTMLAnchorElement | null;
  const statusEl = document.getElementById('updateStatus');
  if (statusEl) statusEl.textContent = !s ? 'sem informação de versões' : s.available ? `${s.latest} disponível${s.skipped ? ' (ignorada)' : ''}` : 'você está na versão mais recente';
  if (!banner || !title || !how || !link) return;
  banner.hidden = !s?.available || s.skipped;
  if (!s?.available) return;
  title.textContent = `Versão ${s.latest} disponível`;
  const firefox = isFirefox();
  how.textContent = firefox
    ? 'O Firefox instala sozinho; Instalar agora antecipa.'
    : 'Baixe o .zip, extraia por cima da pasta da extensão e recarregue.';
  // Direct download of this browser's package when the release has it; the release page otherwise.
  link.href = (firefox ? s.assets?.firefox : s.assets?.chrome) ?? s.url;
  link.textContent = (firefox ? s.assets?.firefox : s.assets?.chrome) ? 'Baixar' : 'Ver versão';
  const page = document.getElementById('releasePage');
  if (page) page.hidden = !(firefox ? s.assets?.firefox : s.assets?.chrome); // the link already opens the release page
  const notesBox = document.getElementById('updateNotesBox');
  const notes = document.getElementById('updateNotes');
  if (notesBox && notes) { notes.textContent = s.notes ?? ''; notesBox.hidden = !s.notes; }
}

function bindUpdateButtons() {
  const msg = (text: string) => { const el = document.getElementById('updateMsg'); if (el) el.textContent = text; };
  const once = (id: string, fn: (b: HTMLButtonElement) => void) => {
    const b = document.getElementById(id) as HTMLButtonElement | null;
    if (b && !b.dataset.bound) { b.dataset.bound = 'true'; fn(b); }
  };
  once('installUpdate', b => b.addEventListener('click', async () => {
    b.disabled = true;
    msg('Pedindo a atualização ao navegador…');
    const result = await applyUpdate();
    msg(result === 'installing'
      ? 'Baixando. A extensão recarrega sozinha em instantes.'
      : isFirefox()
        ? 'O Firefox ainda não liberou. Baixe o .xpi e arraste para o Firefox.'
        : 'Este Chrome não atualiza extensões fora da loja: baixe o .zip, extraia por cima da pasta e clique em Recarregar extensão (aba API).');
    b.disabled = false;
  }));
  once('skipUpdate', b => b.addEventListener('click', async () => {
    if (!lastStatus) return;
    await setUpdatePrefs({ skipped: lastStatus.latest });
    const s = { ...lastStatus, skipped: true };
    showUpdate(s);
    showBadge(s);
  }));
  once('releasePage', b => b.addEventListener('click', () => {
    window.open(lastStatus?.url ?? 'https://github.com/juninmd/leilao-helper/releases/latest', '_blank', 'noopener');
  }));
}

/** Version line, update banner and "Verificar atualizações" in the popup. */
export async function renderUpdate(): Promise<void> {
  const version = document.getElementById('versionText');
  if (version) version.textContent = currentVersion();
  bindUpdateButtons();
  const button = document.getElementById('checkUpdate') as HTMLButtonElement | null;
  if (button && !button.dataset.bound) {
    button.dataset.bound = 'true';
    button.addEventListener('click', async () => {
      button.disabled = true;
      const statusEl = document.getElementById('updateStatus');
      if (statusEl) statusEl.textContent = 'verificando…';
      // A manual check shows the version again even if it was skipped before.
      const prefs = await getUpdatePrefs();
      if (prefs.skipped) await setUpdatePrefs({ skipped: undefined });
      const s = await checkForUpdate({ force: true });
      showUpdate(s);
      showBadge(s);
      button.disabled = false;
    });
  }
  const s = await checkForUpdate();
  showUpdate(s);
  showBadge(s);
}

/** "Verificar atualizações automaticamente" and "Recarregar extensão" (API tab). */
export function bindUpdatePrefs(): void {
  const box = document.getElementById('autoUpdate') as HTMLInputElement | null;
  if (box) {
    void getUpdatePrefs().then(p => { box.checked = p.auto; });
    box.addEventListener('change', () => { void setUpdatePrefs({ auto: box.checked }); });
  }
  document.getElementById('reloadExt')?.addEventListener('click', () => globalThis.chrome?.runtime?.reload?.());
}

/** "Sites" tab: one switch per supported site; a "taxas próprias" tag where the buyer set site fees. */
export async function renderSites(): Promise<void> {
  const list = document.getElementById('siteList');
  if (!list) return;
  const [disabled, stored] = await Promise.all([getDisabledSites(), storageGet<Record<string, unknown>>('sync', [SITE_FEES_KEY])]);
  const fees = cleanSiteFees(stored.ok ? stored.value?.[SITE_FEES_KEY] : undefined);
  list.replaceChildren(...SITES.map(site => {
    const item = document.createElement('li');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = `site-${site.id}`;
    box.checked = !disabled.includes(site.id);
    box.addEventListener('change', async () => {
      const now = new Set(await getDisabledSites());
      if (box.checked) now.delete(site.id); else now.add(site.id);
      await setStored({ [DISABLED_SITES_KEY]: [...now] });
    });
    const label = document.createElement('label');
    label.htmlFor = box.id;
    label.textContent = site.name;
    const domain = document.createElement('span');
    domain.className = 'domain';
    domain.textContent = site.domains[0];
    label.append(domain);
    const own = document.createElement('span');
    own.className = 'own';
    own.textContent = 'taxas próprias';
    own.hidden = !fees[site.id];
    item.append(box, label, own);
    return item;
  }));
}

/** Export/import of the settings as JSON (API tab). `onImported` reloads the form. */
export function bindBackup(onImported: () => void): void {
  const hint = document.getElementById('backupHint');
  const say = (t: string) => { if (hint) hint.textContent = t; };
  document.getElementById('exportSettings')?.addEventListener('click', async () => {
    const blob = new Blob([await exportBackup()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `astral-comet-config-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('Arquivo exportado.');
  });
  const file = document.getElementById('importFile') as HTMLInputElement | null;
  document.getElementById('importSettings')?.addEventListener('click', () => file?.click());
  file?.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    const values = parseBackup(await f.text());
    if (!values) { say('Arquivo inválido: nada foi alterado.'); return; }
    const res = await setStored(values);
    say(res.ok ? 'Configurações importadas.' : 'Não foi possível importar. Tente novamente.');
    if (res.ok) onImported();
  });
}
