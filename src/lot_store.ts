import { Backend, chromeBackend } from './persistent_cache';
import { siteForHost } from './sites';
import type { Selection } from './vehicle_picker';

// Per-lot buyer notes (favorite, target bid, due-diligence checklist), kept only in this browser (storage.local).
export const LOT_PREFIX = 'lot:';
export const MAX_NOTE = 2000;

export const CHECKLIST = [
  { id: 'edital', label: 'Li o edital (taxas, prazos, "conservado" ou "sucata")' },
  { id: 'debts', label: 'Consultei débitos e restrições (Detran, Fazenda, Renajud)' },
  { id: 'yard', label: 'Vistoriei o veículo no pátio' },
  { id: 'auctioneer', label: 'Leiloeira credenciada no Detran e leiloeiro na Junta Comercial' },
  { id: 'docs', label: 'Conferi documentação e prazo de transferência' },
  { id: 'cash', label: 'Tenho o valor à vista reservado' },
] as const;

export interface LotRecord {
  url: string;
  title: string;
  fav: boolean;
  /** Bid the buyer plans to stop at; compared with the computed maximum. */
  target: number;
  checks: string[];
  note: string;
  savedAt: number;
  /** Last numbers the card computed for this lot, shown in the popup without a new FIPE lookup. */
  snap?: LotSnapshot;
  /** Vehicle the buyer chose in "Selecionar veículo", when the lot's own name did not match the FIPE table. */
  pick?: Selection;
}

export interface LotSnapshot {
  fipe: number;
  bid: number;
  /** 0 when no bid is viable (fixed costs exceed FIPE). */
  maxBid: number;
  profit: number;
  /** Site id from src/sites.ts. */
  site: string;
  at: number;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function sanitizeSnapshot(raw: unknown): LotSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (!finite(r.fipe) || r.fipe <= 0 || !finite(r.bid) || r.bid <= 0 || !finite(r.maxBid) || r.maxBid < 0 || !finite(r.profit) || !finite(r.at)) return undefined;
  return { fipe: r.fipe, bid: r.bid, maxBid: r.maxBid, profit: r.profit, site: typeof r.site === 'string' ? r.site.slice(0, 40) : '', at: r.at };
}

/** Room left between the computed maximum and the current bid; negative when the bid already went past it. */
export const slack = (snap: LotSnapshot) => snap.maxBid - snap.bid;

const PICK_CATEGORIES: readonly Selection['categoryKey'][] = ['carros', 'motos', 'caminhoes'];

/** A stored pick with every FIPE code present, or undefined. */
export function sanitizePick(raw: unknown): Selection | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { categoryKey, brandCode, modelCode, yearCode } = raw as Record<string, unknown>;
  const category = PICK_CATEGORIES.find(c => c === categoryKey);
  const code = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,20}$/.test(v);
  if (!category || !code(brandCode) || !code(modelCode) || !code(yearCode)) return undefined;
  return { categoryKey: category, brandCode, modelCode, yearCode };
}

/**
 * Stable id of a lot from its page URL, so every visit finds the same record. Two sites may use the same path or number
 * ("/lote/123"), so the site id is part of the key; Freitas keeps the original form, without it.
 */
export function lotKey(href: string): string {
  const key = legacyLotKey(href);
  const site = siteOf(href);
  return site && site !== 'freitas' ? `${LOT_PREFIX}${site}:${key.slice(LOT_PREFIX.length)}` : key;
}

function siteOf(href: string): string | null {
  try { return siteForHost(new URL(href).hostname)?.id ?? null; } catch { return null; }
}

/** The key without the site, as every version up to 1.4.1 saved it. */
function legacyLotKey(href: string): string {
  try {
    const url = new URL(href);
    const auction = url.searchParams.get('leilaoId');
    const lot = url.searchParams.get('loteNumero');
    if (auction && lot) return `${LOT_PREFIX}${auction}-${lot}`;
    const id = url.searchParams.get('id');
    if (id) return `${LOT_PREFIX}id-${id}`;
    return `${LOT_PREFIX}${url.pathname.toLowerCase()}${url.search}`;
  } catch {
    return `${LOT_PREFIX}${href}`;
  }
}

/** Links shown outside the page (popup, notifications) must point at a supported auction site, whatever is in storage. */
export function safeLotUrl(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && siteForHost(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

export function emptyRecord(url: string, title: string): LotRecord {
  return { url, title, fav: false, target: 0, checks: [], note: '', savedAt: 0 };
}

/** Storage is untrusted input: coerce every field. */
export function sanitize(raw: unknown, fallback: LotRecord): LotRecord {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const known = new Set<string>(CHECKLIST.map(c => c.id));
  const target = typeof r.target === 'number' && Number.isFinite(r.target) && r.target > 0 ? r.target : 0;
  return {
    url: typeof r.url === 'string' ? r.url : fallback.url,
    title: typeof r.title === 'string' ? r.title.slice(0, 200) : fallback.title,
    fav: r.fav === true,
    target,
    checks: Array.isArray(r.checks) ? [...new Set(r.checks.filter((c): c is string => typeof c === 'string' && known.has(c)))] : [],
    note: typeof r.note === 'string' ? r.note.slice(0, MAX_NOTE) : '',
    savedAt: typeof r.savedAt === 'number' ? r.savedAt : 0,
    ...(sanitizeSnapshot(r.snap) ? { snap: sanitizeSnapshot(r.snap) } : {}),
    ...(sanitizePick(r.pick) ? { pick: sanitizePick(r.pick) } : {}),
  };
}

const isBlank = (r: LotRecord) => !r.fav && r.target === 0 && r.checks.length === 0 && r.note.trim() === '' && !r.pick;

export class LotStore {
  constructor(private backend: Backend, private now: () => number = Date.now) {}

  static fromChrome(): LotStore | null {
    const backend = chromeBackend();
    return backend ? new LotStore(backend) : null;
  }

  async get(key: string, url: string, title: string): Promise<LotRecord> {
    const fallback = emptyRecord(url, title);
    const legacy = url && key === lotKey(url) ? legacyLotKey(url) : key;
    try {
      const stored = await this.backend.get([...new Set([key, legacy])]);
      if (stored[key] !== undefined || legacy === key || stored[legacy] === undefined) return sanitize(stored[key], fallback);
      // Saved before the site was part of the key: move it, but only if it belongs to this site and not to a namesake.
      const old = sanitize(stored[legacy], emptyRecord('', ''));
      if (siteOf(old.url) !== siteOf(url)) return fallback;
      await this.backend.set({ [key]: old });
      await this.backend.remove([legacy]);
      return old;
    } catch {
      return fallback;
    }
  }

  /** Remembers the vehicle the buyer chose for this lot, next to whatever else is saved for it. */
  async savePick(url: string, title: string, pick: Selection): Promise<void> {
    const key = lotKey(url);
    await this.save(key, { ...(await this.get(key, url, title)), url, title, pick });
  }

  /** Saves the record. The stamp lets the writer recognise its own change event and ignore it. */
  async save(key: string, record: LotRecord, savedAt = this.now()): Promise<void> {
    try {
      await this.backend.set({ [key]: { ...record, savedAt } });
    } catch { /* notes are a convenience; the page keeps working */ }
  }

  /** Records the buyer follows (favorite or a target bid): those get the popup row and bid alerts. */
  static followed(r: LotRecord): boolean {
    return r.fav || r.target > 0;
  }

  async favorites(): Promise<(LotRecord & { key: string })[]> {
    try {
      const all = await this.backend.get(null);
      return Object.entries(all)
        .filter(([key]) => key.startsWith(LOT_PREFIX))
        .map(([key, raw]) => ({ key, ...sanitize(raw, emptyRecord('', key)) }))
        .filter(r => r.fav)
        .sort((a, b) => b.savedAt - a.savedAt);
    } catch {
      return [];
    }
  }

  /** Drops the favorite flag; a record with nothing else in it is removed instead of left empty. */
  async unfavorite(key: string): Promise<void> {
    const current = { ...(await this.get(key, '', '')), fav: false };
    try {
      if (isBlank(current)) await this.backend.remove([key]);
      else await this.backend.set({ [key]: { ...current, savedAt: this.now() } });
    } catch { /* see save() */ }
  }
}
