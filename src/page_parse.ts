import { extractCurrency, PageFees, parseCurrency } from './lib';

const MONEY = 'R\\$\\s*(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d{2})?';
const PCT = '(\\d{1,2}(?:[.,]\\d{1,2})?)\\s*%';

// Every site words the same fees differently. Freitas: "5% referente à comissão do leiloeiro", "Despesas administrativas
// ... no valor de R$ 1.900,00". Others: "Comissão do leiloeiro: 5%", "taxa administrativa de R$ 1.200,00", "DSAL R$ 900,00".
const COMMISSION = [
  new RegExp(`${PCT}\\s*(?:\\(cinco por cento\\)\\s*)?(?:referente [àa] |a t[íi]tulo de |de |do valor (?:do lance |da arremata[çc][ãa]o )?(?:a t[íi]tulo de |como |de )?)?comiss[ãa]o`, 'i'),
  new RegExp(`comiss[ãa]o(?: do leiloeiro| de leil[ãa]o| do leil[ãa]o)?(?:\\s*(?:de|:|=|\\(|-|–))?\\s*${PCT}`, 'i'),
];
const ADMIN = [
  new RegExp(`Despesas (?:administrativas|operacionais)[^,]*?no valor de\\s*(${MONEY})`, 'i'),
  new RegExp(`(?:taxa|tarifa|despesas?) (?:administrativas?|de administra[çc][ãa]o|operacion(?:al|ais)|de leil[ãa]o)[^\\d;]{0,40}?(${MONEY})`, 'i'),
  new RegExp(`\\bDSAL\\b[^\\d;]{0,60}?(${MONEY})`, 'i'),
];
// After the amount: "/dia", "por dia", "ao dia", "à diária", "(diária)", "por diária". Whole amount only, no backtracking into ",00".
const NOT_DAILY = '(?![\\d,])(?!\\s*(?:\\/|por|ao|[àa])\\s*(?:dia\\b|\\(?di[áa]ri)|\\s*\\(?di[áa]ri)';
const LOGISTICS = [
  new RegExp(`Despesas de log[íi]stica[^,]*?no valor de\\s*(${MONEY})${NOT_DAILY}`, 'i'),
  // A daily yard fee ("Taxa de pátio R$ 60,00 por dia") is not the lot's logistics cost: the settings value stays.
  new RegExp(`(?:taxa|despesas?) de (?:log[íi]stica|remo[çc][ãa]o|p[áa]tio|guarda)[^\\d;]{0,40}?(${MONEY})${NOT_DAILY}`, 'i'),
];
const IPVA_PAID = /IPVA\s*(?:\d{4}\s*)?[:\-–]?\s*(?:est[áa]\s*|j[áa]\s*)?PAGO/i;

const first = (text: string, patterns: RegExp[]) => {
  for (const p of patterns) { const m = text.match(p); if (m) return m[1]; }
  return undefined;
};

/** Fees stated in a lot's or auction's text, any supported site. Missing fees stay undefined (the settings fill them). */
export function parsePageFees(text: string): PageFees {
  const out: PageFees = {};
  if (!text) return out;
  if (IPVA_PAID.test(text)) out.ipvaPaid = true;
  const pct = first(text, COMMISSION);
  if (pct) {
    const rate = parseFloat(pct.replace(',', '.')) / 100;
    if (Number.isFinite(rate) && rate > 0 && rate <= 0.2) out.commissionRate = rate;
  }
  const admin = first(text, ADMIN);
  if (admin) out.adminFee = parseCurrency(admin);
  const logistics = first(text, LOGISTICS);
  if (logistics) out.logisticsFee = parseCurrency(logistics);
  return out;
}

/** Merges fees from several text blocks: the first block that states a fee wins. */
export function mergePageFees(...all: PageFees[]): PageFees {
  const out: PageFees = {};
  for (const f of all) {
    if (out.commissionRate === undefined && f.commissionRate !== undefined) out.commissionRate = f.commissionRate;
    if (out.adminFee === undefined && f.adminFee !== undefined) out.adminFee = f.adminFee;
    if (out.logisticsFee === undefined && f.logisticsFee !== undefined) out.logisticsFee = f.logisticsFee;
    if (f.ipvaPaid) out.ipvaPaid = true;
  }
  return out;
}

const CURRENT = /maior lance|lance atual|[úu]ltimo lance|lance vencedor|lance corrente|valor atual|lance l[íi]der|arrematado por/i;
const INITIAL = /lance inicial|lance m[íi]nimo|valor inicial|valor m[íi]nimo|abertura|1[ºo°]? ?(?:leil[ãa]o|pra[çc]a)|a partir de/i;
// "Valor de avaliação" is the appraisal, often close to FIPE: reading it as the bid turns every lot into a loss.
const NOT_A_BID = /incremento|comiss[ãa]o|taxa|despesa|fipe|parcela|cau[çc][ãa]o|multa|log[íi]stica|avalia[çc][ãa]o|avaliad[oa]/i;

const MONEY_RE = new RegExp(MONEY, 'i');
const MONEY_G = new RegExp(MONEY, 'gi');

/** Money right after a label ("Maior lance: R$ X"), or with `before`, right before it ("R$ X Lance Inicial"). */
function near(text: string, label: RegExp, before: boolean): string | null {
  const m = label.exec(text);
  if (!m) return null;
  const end = m.index + m[0].length;
  const after = text.slice(end, end + 40);
  const a = after.match(MONEY_RE);
  if (a && !NOT_A_BID.test(after.slice(0, a.index)) && !CURRENT.test(after.slice(0, a.index)) && !INITIAL.test(after.slice(0, a.index))) return a[0];
  if (before) {
    const prev = text.slice(Math.max(0, m.index - 30), m.index);
    const last = [...prev.matchAll(MONEY_G)].at(-1);
    if (last && !NOT_A_BID.test(prev.slice(last.index! + last[0].length))) return last[0];
  }
  return null;
}

/**
 * The bid among a lot's text snippets: the current/highest bid first, then the opening bid, then the first money
 * that is not a fee. Smallest snippets are tried first, so a "Maior lance R$ X" box beats a whole card that also
 * lists fees and increments. "Aguardando lances" (or "R$ 0,00") lots have no current bid, so the opening bid is used.
 */
export function pickBidText(candidates: readonly string[]): string {
  const bySize = [...candidates].sort((a, b) => a.length - b.length);
  // "Lance atual: R$ 0,00" means nobody bid yet: fall through to the opening bid instead of a free car.
  for (const c of bySize) { const r = near(c, CURRENT, false); if (r && parseCurrency(r) > 0) return r; }
  for (const c of bySize) { const r = near(c, INITIAL, true); if (r) return r; }
  const plain = candidates.find(t => extractCurrency(t) && !NOT_A_BID.test(t));
  return plain ? extractCurrency(plain)! : '0';
}
