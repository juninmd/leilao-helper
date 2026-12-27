import { Fees } from './lib';
import { storageGet, storageRemove, storageSet, StorageSetResult } from './storage';

export const DEFAULTS = {
  towing: 1500,
  extraCosts: 0,
  adminFee: 1900,
  logisticsFee: 1416,
  atpvFee: 40,
  /** Percent, as shown in the popup (5 = 5%). */
  commissionRate: 5,
  ipvaFee: 0,
  /** Percent under FIPE the car is expected to resell for. */
  resaleDiscount: 0,
  /** Percent profit wanted over the total cost. */
  targetMargin: 0,
};

export const AUTO_LOOKUP_KEY = 'astralCometAutoLookup';
export const TOKEN_KEY = 'fipeToken';
/** Site ids the buyer switched off in the popup (the extension stays idle there). */
export const DISABLED_SITES_KEY = 'disabledSites';
/** Per-site fee overrides: { [siteId]: { commissionRate?, adminFee?, logisticsFee?, towing? } }, same units as DEFAULTS. */
export const SITE_FEES_KEY = 'siteFees';
export const SITE_FEE_FIELDS = ['commissionRate', 'adminFee', 'logisticsFee', 'towing'] as const;
export type SiteFeeField = typeof SITE_FEE_FIELDS[number];
export type SiteFees = Partial<Record<SiteFeeField, number>>;

const FEE_KEYS = Object.keys(DEFAULTS);

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** Only the known fields, as non-negative finite numbers. Anything else in storage is dropped. */
export function cleanSiteFees(value: unknown): Record<string, SiteFees> {
  const out: Record<string, SiteFees> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [site, fees] of Object.entries(value as Record<string, unknown>)) {
    if (!fees || typeof fees !== 'object') continue;
    const clean: SiteFees = {};
    for (const f of SITE_FEE_FIELDS) {
      const v = (fees as Record<string, unknown>)[f];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) clean[f] = f === 'commissionRate' ? Math.min(v, 100) : v;
    }
    if (Object.keys(clean).length) out[site] = clean;
  }
  return out;
}

/** The buyer's fees; with a site id, that site's overrides (popup "Taxas por site") replace the global values. */
export async function getSettings(siteId?: string): Promise<Fees> {
  const res = await storageGet<Record<string, unknown>>('sync', [...FEE_KEYS, SITE_FEES_KEY]);
  const stored = res.ok && res.value ? res.value : {};
  const site = siteId ? cleanSiteFees(stored[SITE_FEES_KEY])[siteId] ?? {} : {};
  const r: Record<string, unknown> = { ...stored, ...site };
  return {
    towing: num(r.towing, DEFAULTS.towing),
    extraCosts: num(r.extraCosts, DEFAULTS.extraCosts),
    adminFee: num(r.adminFee, DEFAULTS.adminFee),
    logisticsFee: num(r.logisticsFee, DEFAULTS.logisticsFee),
    atpvFee: num(r.atpvFee, DEFAULTS.atpvFee),
    commissionRate: num(r.commissionRate, DEFAULTS.commissionRate) / 100,
    ipvaFee: num(r.ipvaFee, DEFAULTS.ipvaFee),
    resaleDiscount: Math.min(num(r.resaleDiscount, DEFAULTS.resaleDiscount), 95) / 100,
    targetMargin: num(r.targetMargin, DEFAULTS.targetMargin) / 100,
  };
}

export async function getAutoLookupEnabled(): Promise<boolean> {
  const res = await storageGet<Record<string, unknown>>('sync', [AUTO_LOOKUP_KEY]);
  if (!res.ok || !res.value) return true;
  return typeof res.value[AUTO_LOOKUP_KEY] === 'boolean' ? res.value[AUTO_LOOKUP_KEY] : true;
}

export function setStored(values: Record<string, unknown>): Promise<StorageSetResult> {
  return storageSet('sync', values);
}

/**
 * The FIPE token is the buyer's secret: it lives in storage.local, never in storage.sync (which the browser copies
 * to the account and every device). Versions up to 1.2 kept it in sync; it is moved here on first read.
 */
export async function getToken(): Promise<string> {
  const local = await storageGet<Record<string, unknown>>('local', [TOKEN_KEY]);
  const own = local.ok && local.value ? local.value[TOKEN_KEY] : undefined;
  if (typeof own === 'string') return own.trim();
  const res = await storageGet<Record<string, unknown>>('sync', [TOKEN_KEY]);
  const legacy = res.ok && res.value ? res.value[TOKEN_KEY] : undefined;
  if (typeof legacy !== 'string') return '';
  const token = legacy.trim();
  if ((await storageSet('local', { [TOKEN_KEY]: token })).ok) await storageRemove('sync', [TOKEN_KEY]);
  return token;
}

/** Saves the token locally and drops any copy an older version left in storage.sync. */
export async function setToken(token: string): Promise<StorageSetResult> {
  const res = await storageSet('local', { [TOKEN_KEY]: token.trim() });
  if (res.ok) await storageRemove('sync', [TOKEN_KEY]);
  return res;
}

export async function getDisabledSites(): Promise<string[]> {
  const res = await storageGet<Record<string, unknown>>('sync', [DISABLED_SITES_KEY]);
  const v = res.ok && res.value ? res.value[DISABLED_SITES_KEY] : undefined;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export async function isSiteEnabled(siteId: string): Promise<boolean> {
  return !(await getDisabledSites()).includes(siteId);
}

/** Every setting the popup owns (not caches or lot notes), for the JSON backup. */
export const BACKUP_KEYS = [...FEE_KEYS, AUTO_LOOKUP_KEY, DISABLED_SITES_KEY, SITE_FEES_KEY] as const;

const CARD_SETTING_KEYS = new Set<string>([...FEE_KEYS, SITE_FEES_KEY, AUTO_LOOKUP_KEY, DISABLED_SITES_KEY]);
/** Sync keys that can change a lot card; update and bid-alert prefs must not trigger a page rescan. */
export function affectsCard(key: string): boolean {
  return CARD_SETTING_KEYS.has(key);
}

/** Settings from a backup file, validated: unknown keys and bad values are dropped. The FIPE token is never exported. */
export function parseBackup(json: string): Record<string, unknown> | null {
  let data: unknown;
  try { data = JSON.parse(json); } catch { return null; }
  if (!data || typeof data !== 'object') return null;
  const src = ((data as Record<string, unknown>).settings ?? data) as Record<string, unknown>;
  if (!src || typeof src !== 'object') return null;
  const out: Record<string, unknown> = {};
  for (const k of FEE_KEYS) {
    const v = src[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  if (typeof src[AUTO_LOOKUP_KEY] === 'boolean') out[AUTO_LOOKUP_KEY] = src[AUTO_LOOKUP_KEY];
  if (Array.isArray(src[DISABLED_SITES_KEY])) out[DISABLED_SITES_KEY] = (src[DISABLED_SITES_KEY] as unknown[]).filter(x => typeof x === 'string');
  if (src[SITE_FEES_KEY] !== undefined) out[SITE_FEES_KEY] = cleanSiteFees(src[SITE_FEES_KEY]);
  return Object.keys(out).length ? out : null;
}

export async function exportBackup(): Promise<string> {
  const res = await storageGet<Record<string, unknown>>('sync', [...BACKUP_KEYS]);
  // Values never changed are not in storage: write their defaults, so a restored file brings back every setting.
  const settings = { ...DEFAULTS, [AUTO_LOOKUP_KEY]: true, [DISABLED_SITES_KEY]: [], [SITE_FEES_KEY]: {}, ...(res.ok && res.value ? res.value : {}) };
  return JSON.stringify({ app: 'astral-comet', exportedAt: new Date().toISOString(), settings }, null, 2);
}
