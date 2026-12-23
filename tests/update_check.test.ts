import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkForUpdate, compareVersions, UPDATE_KEY, versionFromTag } from '../src/update_check';

describe('version helpers', () => {
  it('reads plain vX.Y.Z tags only', () => {
    expect(versionFromTag('v1.2.3')).toBe('1.2.3');
    expect(versionFromTag('1.10.0')).toBe('1.10.0');
    expect(versionFromTag('v2026.11.10-abc')).toBeNull();
    expect(versionFromTag(undefined)).toBeNull();
  });

  it('compares numerically', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.9.0', '1.0.0')).toBe(-1);
  });
});

describe('checkForUpdate', () => {
  const original = globalThis.chrome;
  let store: Record<string, unknown>;
  let calls: number;
  const release = (tag: string, extra: Record<string, unknown> = {}) => (async () => {
    calls++;
    return new Response(JSON.stringify({ tag_name: tag, html_url: `https://github.com/juninmd/leilao-helper/releases/tag/${tag}`, ...extra }), { status: 200 });
  }) as unknown as typeof fetch;

  beforeEach(() => {
    store = {};
    calls = 0;
    globalThis.chrome = {
      runtime: { id: 'x', getManifest: () => ({ version: '1.1.0' }) },
      storage: { local: {
        get: (keys: string[], cb: (v: unknown) => void) => cb(Object.fromEntries(keys.filter(k => k in store).map(k => [k, store[k]]))),
        set: (items: Record<string, unknown>, cb: () => void) => { Object.assign(store, items); cb(); },
      } },
    } as unknown as typeof chrome;
  });
  afterEach(() => { globalThis.chrome = original; });

  it('flags a newer release and caches it for 12 h', async () => {
    const s = await checkForUpdate({ now: 1000, fetchImpl: release('v1.2.0') });
    expect(s).toMatchObject({ latest: '1.2.0', current: '1.1.0', available: true, url: 'https://github.com/juninmd/leilao-helper/releases/tag/v1.2.0' });
    await checkForUpdate({ now: 2000, fetchImpl: release('v9.9.9') });
    expect(calls).toBe(1);
    expect((store[UPDATE_KEY] as { latest: string }).latest).toBe('1.2.0');
    const forced = await checkForUpdate({ now: 3000, force: true, fetchImpl: release('v1.3.0') });
    expect(forced?.latest).toBe('1.3.0');
  });

  it('same or older release is not an update; a prerelease is ignored', async () => {
    expect((await checkForUpdate({ fetchImpl: release('v1.1.0') }))?.available).toBe(false);
    expect(await checkForUpdate({ force: true, fetchImpl: release('v2.0.0', { prerelease: true }) })).toMatchObject({ latest: '1.1.0' });
  });

  it('offline or 404 is "no news", never an error', async () => {
    const down = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    expect(await checkForUpdate({ fetchImpl: down })).toBeNull();
    const missing = (async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
    expect(await checkForUpdate({ fetchImpl: missing })).toBeNull();
  });

  it('a failed check backs off for an hour instead of calling the API on every open (#47)', async () => {
    await checkForUpdate({ now: 0, fetchImpl: release('v1.2.0') });
    let limited = 0;
    const rateLimited = (async () => { limited++; return new Response('{}', { status: 403 }); }) as unknown as typeof fetch;
    const later = 13 * 60 * 60 * 1000; // cache stale
    expect(await checkForUpdate({ now: later, fetchImpl: rateLimited })).toMatchObject({ latest: '1.2.0' });
    expect(await checkForUpdate({ now: later + 60_000, fetchImpl: rateLimited })).toMatchObject({ latest: '1.2.0' });
    expect(await checkForUpdate({ now: later + 120_000, fetchImpl: rateLimited })).toMatchObject({ latest: '1.2.0' });
    expect(limited).toBe(1);
    await checkForUpdate({ now: later + 61 * 60_000, fetchImpl: release('v1.3.0') });
    expect(calls).toBe(2);
    expect(await checkForUpdate({ now: later + 62 * 60_000, force: true, fetchImpl: rateLimited })).toMatchObject({ latest: '1.3.0' });
    expect(limited).toBe(2);
  });

  it('waits as long as GitHub asks after a rate limit, within 5 min..24 h (#47)', async () => {
    const MIN = 60_000;
    let limited = 0;
    const limitedWith = (headers: Record<string, string>, status = 429) =>
      (async () => { limited++; return new Response('{}', { status, headers }); }) as unknown as typeof fetch;
    // Retry-After longer than the default hour: no call until it passes.
    await checkForUpdate({ now: 0, fetchImpl: limitedWith({ 'Retry-After': '7200' }) });
    await checkForUpdate({ now: 61 * MIN, fetchImpl: limitedWith({}) });
    expect(limited).toBe(1);
    await checkForUpdate({ now: 121 * MIN, fetchImpl: release('v1.2.0') });
    expect(calls).toBe(1);

    // Primary limit: X-RateLimit-Reset says the quota is back in 10 min, so the next check does not wait the whole hour.
    const t = 20 * 60 * MIN; // 12 h cache stale again
    limited = 0;
    await checkForUpdate({ now: t, fetchImpl: limitedWith({ 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String((t + 10 * MIN) / 1000) }, 403) });
    await checkForUpdate({ now: t + 9 * MIN, fetchImpl: limitedWith({}) });
    expect(limited).toBe(1);
    expect(await checkForUpdate({ now: t + 11 * MIN, fetchImpl: release('v1.3.0') })).toMatchObject({ latest: '1.3.0' });
    expect(calls).toBe(2);

    // Nonsense or huge values are clamped: at least 5 min, at most 24 h.
    const u = t + 40 * 60 * MIN;
    limited = 0;
    await checkForUpdate({ now: u, fetchImpl: limitedWith({ 'Retry-After': '0' }) });
    await checkForUpdate({ now: u + 4 * MIN, fetchImpl: limitedWith({}) });
    expect(limited).toBe(1);
    await checkForUpdate({ now: u + 6 * MIN, fetchImpl: limitedWith({ 'Retry-After': '99999999' }) });
    expect(limited).toBe(2);
    await checkForUpdate({ now: u + 6 * MIN + 23 * 60 * MIN, fetchImpl: limitedWith({}) });
    expect(limited).toBe(2);
    await checkForUpdate({ now: u + 6 * MIN + 24 * 60 * MIN + MIN, fetchImpl: release('v1.4.0') });
    expect(calls).toBe(3);
  });
});

describe('retryDelay', () => {
  it('reads Retry-After as seconds or a date, X-RateLimit-Reset only when the quota is spent', async () => {
    const { retryDelay, RETRY_AFTER_FAILURE_MS } = await import('../src/update_check');
    const now = Date.parse('2026-12-23T10:00:00Z');
    expect(retryDelay(new Headers({ 'Retry-After': '600' }), now)).toBe(600_000);
    expect(retryDelay(new Headers({ 'Retry-After': 'Wed, 23 Dec 2026 12:00:00 GMT' }), now)).toBe(2 * 60 * 60 * 1000);
    expect(retryDelay(new Headers({ 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(now / 1000 + 1800) }), now)).toBe(1_800_000);
    expect(retryDelay(new Headers({ 'X-RateLimit-Remaining': '12', 'X-RateLimit-Reset': String(now / 1000 + 1800) }), now)).toBe(RETRY_AFTER_FAILURE_MS);
    expect(retryDelay(new Headers({ 'Retry-After': 'soon' }), now)).toBe(RETRY_AFTER_FAILURE_MS);
    expect(retryDelay(undefined, now)).toBe(RETRY_AFTER_FAILURE_MS);
  });
});

describe('release details', () => {
  it('keeps only this repo\'s Chrome zip and Firefox xpi', async () => {
    const { pickAssets } = await import('../src/update_check');
    const base = 'https://github.com/juninmd/leilao-helper/releases/download/v1.2.0/';
    expect(pickAssets([
      { name: 'leilao-helper-1.2.0-chrome.zip', browser_download_url: `${base}leilao-helper-1.2.0-chrome.zip` },
      { name: 'leilao-helper-1.2.0-firefox.xpi', browser_download_url: `${base}leilao-helper-1.2.0-firefox.xpi` },
      { name: 'updates.json', browser_download_url: `${base}updates.json` },
    ])).toEqual({ chrome: `${base}leilao-helper-1.2.0-chrome.zip`, firefox: `${base}leilao-helper-1.2.0-firefox.xpi` });
    expect(pickAssets([{ name: 'x-chrome.zip', browser_download_url: 'https://evil.example/x-chrome.zip' }])).toEqual({});
    expect(pickAssets(null)).toEqual({});
  });

  it('cleans and trims notes', async () => {
    const { cleanNotes } = await import('../src/update_check');
    expect(cleanNotes('<!-- x -->\r\n## Novidades\r\n\r\n\r\n\r\n- **a** ([#45](https://x))')).toBe('Novidades\n\n• a (#45)');
    expect(cleanNotes('a'.repeat(2000))!.length).toBe(1501);
    expect(cleanNotes('')).toBeUndefined();
    expect(cleanNotes(42)).toBeUndefined();
  });
});

describe('skipping a version and automatic checks', () => {
  const original = globalThis.chrome;
  let local: Record<string, unknown>;
  let sync: Record<string, unknown>;
  const area = (store: () => Record<string, unknown>) => ({
    get: (keys: string[], cb: (v: unknown) => void) => cb(Object.fromEntries(keys.filter(k => k in store()).map(k => [k, store()[k]]))),
    set: (items: Record<string, unknown>, cb: () => void) => { Object.assign(store(), items); cb(); },
  });
  beforeEach(() => {
    local = {}; sync = {};
    globalThis.chrome = { runtime: { id: 'x', getManifest: () => ({ version: '1.1.0' }) }, storage: { local: area(() => local), sync: area(() => sync) } } as unknown as typeof chrome;
  });
  afterEach(() => { globalThis.chrome = original; });

  it('a skipped version is still available but flagged, and a newer one is not skipped', async () => {
    const { checkForUpdate, setUpdatePrefs, getUpdatePrefs } = await import('../src/update_check');
    expect(await getUpdatePrefs()).toEqual({ auto: true, skipped: undefined });
    await setUpdatePrefs({ skipped: '1.2.0' });
    const rel = (tag: string) => (async () => new Response(JSON.stringify({ tag_name: tag, html_url: 'https://github.com/juninmd/leilao-helper/releases/tag/' + tag, body: 'notas' }), { status: 200 })) as unknown as typeof fetch;
    expect(await checkForUpdate({ force: true, fetchImpl: rel('v1.2.0') })).toMatchObject({ available: true, skipped: true, notes: 'notas' });
    expect(await checkForUpdate({ force: true, fetchImpl: rel('v1.3.0') })).toMatchObject({ available: true, skipped: false });
    expect((await setUpdatePrefs({ auto: false })).auto).toBe(false);
    expect((await getUpdatePrefs()).skipped).toBe('1.2.0');
  });

  it('applyUpdate: manual where the browser cannot update the extension itself', async () => {
    const { applyUpdate } = await import('../src/update_check');
    expect(await applyUpdate()).toBe('manual');
    (globalThis.chrome.runtime as unknown as { requestUpdateCheck: unknown }).requestUpdateCheck = async () => ({ status: 'update_available' });
    expect(await applyUpdate()).toBe('installing');
    (globalThis.chrome.runtime as unknown as { requestUpdateCheck: unknown }).requestUpdateCheck = (cb: (s: string) => void) => cb('no_update');
    expect(await applyUpdate()).toBe('manual');
  });
});
