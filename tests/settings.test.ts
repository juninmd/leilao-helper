import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanSiteFees, getDisabledSites, getSettings, isSiteEnabled, exportBackup, parseBackup, affectsCard } from '../src/settings';

describe('site fees and enabled sites', () => {
  const original = globalThis.chrome;
  let sync: Record<string, unknown>;
  beforeEach(() => {
    sync = {};
    globalThis.chrome = { runtime: { id: 'x' }, storage: { sync: {
      get: (keys: string[], cb: (v: unknown) => void) => cb(Object.fromEntries(keys.filter(k => k in sync).map(k => [k, sync[k]]))),
      set: (items: Record<string, unknown>, cb: () => void) => { Object.assign(sync, items); cb(); },
    } } } as unknown as typeof chrome;
  });
  afterEach(() => { globalThis.chrome = original; });

  it('a backup made before any change can be restored', async () => {
    expect(parseBackup(await exportBackup())).toMatchObject({ commissionRate: 5, towing: 1500, disabledSites: [], siteFees: {}, astralCometAutoLookup: true });
  });

  it('a site override replaces only the fields it sets', async () => {
    sync = { commissionRate: 5, adminFee: 1900, towing: 1500, siteFees: { copart: { commissionRate: 10, adminFee: 500 } } };
    const copart = await getSettings('copart');
    expect(copart.commissionRate).toBeCloseTo(0.1);
    expect(copart.adminFee).toBe(500);
    expect(copart.towing).toBe(1500);
    const other = await getSettings('mega');
    expect(other.commissionRate).toBeCloseTo(0.05);
    expect((await getSettings()).adminFee).toBe(1900);
  });

  it('disabled sites', async () => {
    expect(await getDisabledSites()).toEqual([]);
    sync = { disabledSites: ['copart', 3] };
    expect(await getDisabledSites()).toEqual(['copart']);
    expect(await isSiteEnabled('copart')).toBe(false);
    expect(await isSiteEnabled('mega')).toBe(true);
  });

  it('only card settings trigger a page rescan', () => {
    for (const key of ['commissionRate', 'adminFee', 'siteFees', 'astralCometAutoLookup', 'disabledSites']) expect(affectsCard(key)).toBe(true);
    for (const key of ['bidAlerts', 'astralCometUpdatePrefs', 'unrelated']) expect(affectsCard(key)).toBe(false);
  });
});

describe('cleanSiteFees', () => {
  it('drops unknown fields and bad values, caps the commission', () => {
    expect(cleanSiteFees({ a: { commissionRate: 500, adminFee: -1, logisticsFee: 'x', foo: 1, towing: 0 }, b: {}, c: null }))
      .toEqual({ a: { commissionRate: 100, towing: 0 } });
    expect(cleanSiteFees('nope')).toEqual({});
  });
});

describe('parseBackup', () => {
  it('reads an exported file and validates it', () => {
    const file = JSON.stringify({ app: 'astral-comet', settings: { commissionRate: 6, adminFee: 'x', fipeToken: 'secret', disabledSites: ['vip', 1], siteFees: { vip: { adminFee: 900 } }, astralCometAutoLookup: false } });
    expect(parseBackup(file)).toEqual({ commissionRate: 6, disabledSites: ['vip'], siteFees: { vip: { adminFee: 900 } }, astralCometAutoLookup: false });
  });
  it('rejects junk', () => {
    expect(parseBackup('not json')).toBeNull();
    expect(parseBackup('{"foo": 1}')).toBeNull();
    expect(parseBackup('null')).toBeNull();
  });
});
