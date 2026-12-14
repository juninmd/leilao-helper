// Bid alerts: when a lot the buyer follows (favorite or target bid) gets a bid above their target or above the computed
// maximum, the background shows one browser notification. Only the crossing notifies, not every later bid.
// Bids are read from auction tabs the buyer has open; the extension never fetches auction pages by itself.

export const BID_ALERTS_KEY = 'bidAlerts';          // storage.sync, boolean, default on
export const BID_WATCH_KEY = 'astralCometBidWatch'; // storage.local, last state per lot
export const MAX_WATCHED = 200;

export interface BidReport {
  type: 'astral-bid';
  key: string;
  title: string;
  url: string;
  bid: number;
  /** Computed maximum bid; 0 when no bid is viable. */
  maxBid: number;
  /** Buyer's target bid; 0 when unset. */
  target: number;
}

export interface WatchState { bid: number; overTarget: boolean; overMax: boolean; at: number }

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const money = (v: number) => brl.format(Math.round(v)).replace(/ /g, ' ');

export function isBidReport(m: unknown): m is BidReport {
  const r = m as Record<string, unknown> | null;
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  return !!r && r.type === 'astral-bid' && typeof r.key === 'string' && r.key.startsWith('lot:') && typeof r.title === 'string'
    && typeof r.url === 'string' && n(r.bid) && n(r.maxBid) && n(r.target);
}

/**
 * New state for the lot and the message to show, if any. The first report of a lot only sets the baseline:
 * a bid already over the line when the buyer opens the page is on the card, not news.
 */
export function bidTransition(prev: WatchState | undefined, r: BidReport, now: number): { state: WatchState; message: string | null } {
  const overTarget = r.target > 0 && r.bid > r.target;
  const overMax = r.maxBid > 0 && r.bid > r.maxBid;
  const state: WatchState = { bid: r.bid, overTarget, overMax, at: now };
  if (!prev || r.bid <= prev.bid) return { state, message: null };
  const name = r.title.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Lote';
  if (overMax && !prev.overMax) return { state, message: `${name}: o lance foi a ${money(r.bid)} e passou do lance máximo de ${money(r.maxBid)}. Daqui para cima é prejuízo.` };
  if (overTarget && !prev.overTarget) return { state, message: `${name}: o lance foi a ${money(r.bid)} e passou do seu alvo de ${money(r.target)}.` };
  return { state, message: null };
}

/** Keeps the most recent MAX_WATCHED lots. */
export function pruneWatch(watch: Record<string, WatchState>): Record<string, WatchState> {
  const entries = Object.entries(watch);
  if (entries.length <= MAX_WATCHED) return watch;
  return Object.fromEntries(entries.sort((a, b) => b[1].at - a[1].at).slice(0, MAX_WATCHED));
}
