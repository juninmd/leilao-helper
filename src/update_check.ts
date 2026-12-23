import { storageGet, storageSet } from './storage';

/** Releases are tagged vX.Y.Z by .github/workflows/release.yml from Conventional Commits. */
export const RELEASES_API = 'https://api.github.com/repos/juninmd/leilao-helper/releases/latest';
export const UPDATE_KEY = 'astralCometUpdate';
/** Buyer's update preferences (storage.sync): automatic checks on/off and a version they chose to skip. */
export const UPDATE_PREFS_KEY = 'astralCometUpdatePrefs';
export const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;
/** Time of the last failed check (rate limit, 5xx, offline, bad release), so automatic checks back off instead of retrying on every popup open. */
export const UPDATE_ATTEMPT_KEY = 'astralCometUpdateAttempt';
export const RETRY_AFTER_FAILURE_MS = 60 * 60 * 1000;
/** When the next automatic check may run after a failure: what GitHub asked for (Retry-After, X-RateLimit-Reset), else the hour above. */
export const UPDATE_RETRY_AT_KEY = 'astralCometUpdateRetryAt';
const MIN_RETRY_MS = 5 * 60 * 1000;
const MAX_RETRY_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_PREFIX = 'https://github.com/juninmd/leilao-helper/releases/download/';
const NOTES_MAX = 1500;

export interface ReleaseAssets {
  /** leilao-helper-X.Y.Z-chrome.zip */
  chrome?: string;
  /** leilao-helper-X.Y.Z-firefox.xpi (signed) */
  firefox?: string;
}

export interface UpdateInfo {
  /** Latest released version, without the "v". */
  latest: string;
  /** Release page (notes and downloads). */
  url: string;
  checkedAt: number;
  /** Release notes (Markdown as written by the release workflow), trimmed. */
  notes?: string;
  /** Direct downloads for this release, only from this repository's releases. */
  assets?: ReleaseAssets;
  publishedAt?: string;
}

export interface UpdateStatus extends UpdateInfo {
  current: string;
  available: boolean;
  /** The buyer clicked "Ignorar esta versão" for exactly this release. */
  skipped: boolean;
}

export interface UpdatePrefs { auto: boolean; skipped?: string }

export async function getUpdatePrefs(): Promise<UpdatePrefs> {
  const res = await storageGet<Record<string, unknown>>('sync', [UPDATE_PREFS_KEY]);
  const v = res.ok ? res.value?.[UPDATE_PREFS_KEY] as Partial<UpdatePrefs> | undefined : undefined;
  return { auto: typeof v?.auto === 'boolean' ? v.auto : true, skipped: typeof v?.skipped === 'string' ? v.skipped : undefined };
}

export async function setUpdatePrefs(patch: Partial<UpdatePrefs>): Promise<UpdatePrefs> {
  const next = { ...(await getUpdatePrefs()), ...patch };
  await storageSet('sync', { [UPDATE_PREFS_KEY]: next });
  return next;
}

/** The Chrome zip and the Firefox xpi among a release's assets. Anything not hosted on this repo's releases is ignored. */
export function pickAssets(assets: unknown): ReleaseAssets {
  const out: ReleaseAssets = {};
  if (!Array.isArray(assets)) return out;
  for (const a of assets as { name?: unknown; browser_download_url?: unknown }[]) {
    const url = a?.browser_download_url;
    const name = typeof a?.name === 'string' ? a.name : '';
    if (typeof url !== 'string' || !url.startsWith(DOWNLOAD_PREFIX)) continue;
    if (!out.chrome && /-chrome\.zip$/i.test(name)) out.chrome = url;
    if (!out.firefox && /-firefox\.xpi$/i.test(name)) out.firefox = url;
  }
  return out;
}

/** Release notes as plain text for the popup: no HTML comments, at most NOTES_MAX characters. */
export function cleanNotes(body: unknown): string | undefined {
  if (typeof body !== 'string') return undefined;
  const text = body.replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')          // "## Novidades" → "Novidades"
    .replace(/^[ \t]*[-*][ \t]+/gm, '• ')       // bullets
    .replace(/\*\*(.+?)\*\*/g, '$1')       // bold
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // links keep their text
    .replace(/\n{3,}/g, '\n\n').trim();
  if (!text) return undefined;
  return text.length > NOTES_MAX ? `${text.slice(0, NOTES_MAX).trimEnd()}…` : text;
}

/** "v1.2.3" → "1.2.3"; null for tags that are not plain dotted numbers. */
export function versionFromTag(tag: unknown): string | null {
  if (typeof tag !== 'string') return null;
  const m = tag.trim().match(/^v?(\d+(?:\.\d+){1,3})$/);
  return m ? m[1] : null;
}

/** Numeric comparison of dotted versions: 1.10.0 > 1.9.9. Missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

export function currentVersion(): string {
  return globalThis.chrome?.runtime?.getManifest?.().version ?? '0.0.0';
}

/**
 * How long to wait before the next automatic check after a failed response. GitHub says when the anonymous quota
 * comes back (X-RateLimit-Reset with X-RateLimit-Remaining: 0) or how long to back off (Retry-After, seconds or a date).
 * Without either, an hour. Always between 5 min and 24 h, so a bad header neither hammers the API nor stops checks for good.
 */
export function retryDelay(headers: Pick<Headers, 'get'> | undefined, now: number): number {
  let ms = NaN;
  const after = headers?.get('retry-after')?.trim();
  if (after) ms = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - now;
  const reset = headers?.get('x-ratelimit-reset')?.trim();
  if (Number.isNaN(ms) && headers?.get('x-ratelimit-remaining')?.trim() === '0' && reset && /^\d+$/.test(reset)) ms = Number(reset) * 1000 - now;
  if (Number.isNaN(ms)) return RETRY_AFTER_FAILURE_MS;
  return Math.min(MAX_RETRY_MS, Math.max(MIN_RETRY_MS, ms));
}

const statusOf = (info: UpdateInfo, current: string, skipped?: string): UpdateStatus => {
  const available = compareVersions(info.latest, current) > 0;
  return { ...info, current, available, skipped: available && skipped === info.latest };
};

/**
 * Latest release from GitHub, cached for 12 h in storage.local (the API allows 60 anonymous calls/hour).
 * Never throws: offline, rate-limited or a repo without releases just means "no news".
 */
export async function checkForUpdate(opts: { force?: boolean; now?: number; fetchImpl?: typeof fetch } = {}): Promise<UpdateStatus | null> {
  const now = opts.now ?? Date.now();
  const current = currentVersion();
  const { skipped } = await getUpdatePrefs();
  const status = (info: UpdateInfo, cur: string) => statusOf(info, cur, skipped);
  const cached = await storageGet<Record<string, unknown>>('local', [UPDATE_KEY, UPDATE_ATTEMPT_KEY, UPDATE_RETRY_AT_KEY]);
  const prev = cached.ok ? (cached.value?.[UPDATE_KEY] as UpdateInfo | undefined) : undefined;
  const usable = prev && typeof prev.latest === 'string' ? prev : undefined;
  const failedAt = cached.ok ? cached.value?.[UPDATE_ATTEMPT_KEY] : undefined;
  const retryAt = cached.ok ? cached.value?.[UPDATE_RETRY_AT_KEY] : undefined;
  const fallback = () => usable ? status(usable, current) : null;
  if (!opts.force && usable && now - usable.checkedAt < CHECK_EVERY_MS) return status(usable, current);
  if (!opts.force && typeof failedAt === 'number' && now - failedAt >= 0) {
    // Values from before UPDATE_RETRY_AT_KEY existed (or a success, which stores 0) fall back to the plain hour.
    const until = typeof retryAt === 'number' && retryAt > failedAt ? retryAt : failedAt + RETRY_AFTER_FAILURE_MS;
    if (now < until) return fallback();
  }
  const failed = async (res?: Response) => {
    await storageSet('local', { [UPDATE_ATTEMPT_KEY]: now, [UPDATE_RETRY_AT_KEY]: now + retryDelay(res?.headers, now) });
    return fallback();
  };

  try {
    const res = await (opts.fetchImpl ?? fetch)(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!res.ok) return await failed(res);
    const body = await res.json() as { tag_name?: unknown; html_url?: unknown; draft?: unknown; prerelease?: unknown; body?: unknown; assets?: unknown; published_at?: unknown };
    const latest = versionFromTag(body.tag_name);
    if (!latest || body.draft || body.prerelease) return await failed();
    const info: UpdateInfo = { latest, url: typeof body.html_url === 'string' && body.html_url.startsWith('https://github.com/') ? body.html_url : 'https://github.com/juninmd/leilao-helper/releases/latest', checkedAt: now,
      notes: cleanNotes(body.body), assets: pickAssets(body.assets), publishedAt: typeof body.published_at === 'string' ? body.published_at : undefined };
    await storageSet('local', { [UPDATE_KEY]: info, [UPDATE_ATTEMPT_KEY]: 0, [UPDATE_RETRY_AT_KEY]: 0 });
    return status(info, current);
  } catch {
    return await failed();
  }
}

/** Toolbar badge: "↑" while a newer release exists (and the buyer has not skipped it). */
export function showBadge(s: UpdateStatus | null) {
  const action = globalThis.chrome?.action;
  if (!action) return;
  const show = Boolean(s?.available && !s.skipped);
  try {
    void action.setBadgeText({ text: show ? '↑' : '' });
    if (show) void action.setBadgeBackgroundColor({ color: '#9d8cff' });
    void action.setTitle({ title: show ? `Astral Comet: versão ${s!.latest} disponível` : 'Configurações' });
  } catch { /* the badge is a hint; never break the caller */ }
}

export type ApplyResult = 'installing' | 'manual';

/**
 * "Instalar agora": asks the browser to fetch the update right away. Works where the browser itself updates the
 * extension (Firefox with the signed .xpi, Chrome Web Store); the background then reloads into the new version.
 * Unpacked Chrome installs cannot update themselves: 'manual' means download the zip and reload.
 */
export async function applyUpdate(): Promise<ApplyResult> {
  type Check = (cb?: (status: unknown) => void) => unknown;
  const runtime = globalThis.chrome?.runtime as unknown as { requestUpdateCheck?: Check } | undefined;
  if (!runtime?.requestUpdateCheck) return 'manual';
  try {
    const result = await new Promise<unknown>((resolve) => {
      const maybe: unknown = runtime.requestUpdateCheck!((status: unknown) => resolve(status));
      if (maybe && typeof (maybe as Promise<unknown>).then === 'function') (maybe as Promise<unknown>).then(resolve, () => resolve(null));
    });
    const status = typeof result === 'string' ? result : (result as { status?: string } | null)?.status;
    return status === 'update_available' ? 'installing' : 'manual';
  } catch {
    return 'manual';
  }
}
