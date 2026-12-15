import { describe, expect, it } from 'vitest';
import { BidReport, bidTransition, isBidReport, MAX_WATCHED, pruneWatch, WatchState } from '../src/bid_alerts';
import { sortFavorites } from '../src/popup_extras';
import { emptyRecord } from '../src/lot_store';

const report = (bid: number, extra: Partial<BidReport> = {}): BidReport =>
  ({ type: 'astral-bid', key: 'lot:1-1', title: 'Onix LT 2019', url: 'https://www.copart.com.br/lot/1', bid, maxBid: 42300, target: 40000, ...extra });

describe('bidTransition', () => {
  it('only sets a baseline on the first report', () => {
    expect(bidTransition(undefined, report(45000), 1).message).toBeNull();
  });

  it('notifies once when the bid crosses the target, then once for the maximum', () => {
    let { state } = bidTransition(undefined, report(38500), 1);
    let step = bidTransition(state, report(40500), 2);
    expect(step.message).toContain('passou do seu alvo de R$ 40.000');
    state = step.state;
    step = bidTransition(state, report(41000), 3);
    expect(step.message).toBeNull();
    step = bidTransition(step.state, report(42500), 4);
    expect(step.message).toContain('passou do lance máximo de R$ 42.300');
    step = bidTransition(step.state, report(43000), 5);
    expect(step.message).toBeNull();
  });

  it('a jump over both lines reports the maximum; no target means no target alert', () => {
    const { state } = bidTransition(undefined, report(30000), 1);
    expect(bidTransition(state, report(50000), 2).message).toContain('lance máximo');
    const free = bidTransition(undefined, report(30000, { target: 0 }), 1).state;
    expect(bidTransition(free, report(41000, { target: 0 }), 2).message).toBeNull();
  });

  it('a lower or equal bid (page reload, recalculation) never notifies', () => {
    const prev: WatchState = { bid: 41000, overTarget: false, overMax: false, at: 1 };
    expect(bidTransition(prev, report(41000), 2).message).toBeNull();
  });
});

describe('isBidReport and pruneWatch', () => {
  it('rejects anything that is not a well-formed report', () => {
    expect(isBidReport(report(1))).toBe(true);
    expect(isBidReport({ ...report(1), key: 'cache:x' })).toBe(false);
    expect(isBidReport({ ...report(1), bid: NaN })).toBe(false);
    expect(isBidReport(null)).toBe(false);
  });

  it('keeps the most recent lots', () => {
    const watch = Object.fromEntries(Array.from({ length: MAX_WATCHED + 5 }, (_, i) => [`lot:${i}`, { bid: 1, overTarget: false, overMax: false, at: i }]));
    const pruned = pruneWatch(watch);
    expect(Object.keys(pruned)).toHaveLength(MAX_WATCHED);
    expect(pruned['lot:0']).toBeUndefined();
    expect(pruned[`lot:${MAX_WATCHED + 4}`]).toBeDefined();
  });
});

describe('sortFavorites', () => {
  const rec = (title: string, maxBid?: number, bid = 10000) => ({
    ...emptyRecord('', title), key: title,
    ...(maxBid === undefined ? {} : { snap: { fipe: 30000, bid, maxBid, profit: 0, site: 'copart', at: 1 } }),
  });
  it('orders by room left under the maximum, lots without numbers last', () => {
    const favs = [rec('none'), rec('tight', 11000), rec('wide', 20000), rec('over', 9000), rec('unviable', 0)];
    expect(sortFavorites(favs, 'slack').map(f => f.title)).toEqual(['wide', 'tight', 'over', 'none', 'unviable']);
    expect(sortFavorites(favs, 'recent')).toBe(favs);
  });
});
