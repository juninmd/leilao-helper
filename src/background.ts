import { checkForUpdate, getUpdatePrefs, showBadge } from './update_check';
import { BID_ALERTS_KEY, BID_WATCH_KEY, BidReport, bidTransition, isBidReport, pruneWatch, WatchState } from './bid_alerts';
import { safeLotUrl } from './lot_store';
import { storageGet, storageSet } from './storage';

// Looks for a newer GitHub release twice a day and flags it on the toolbar icon.
// Firefox builds signed by the release workflow also update themselves through gecko.update_url;
// Chrome Web Store installs update through the store. Either way, apply a downloaded update right away.
const ALARM = 'astral-comet-update-check';

// Automatic checks only; "Verificar atualizações" in the popup checks even with them switched off.
const run = async (force = false) => {
  const prefs = await getUpdatePrefs();
  if (!prefs.auto) return showBadge(null);
  showBadge(await checkForUpdate({ force }));
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM, { periodInMinutes: 12 * 60, delayInMinutes: 1 });
  void run(true);
});
chrome.runtime.onStartup.addListener(() => void run());
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM) void run(true);
});
// The browser downloaded a new version (Firefox .xpi, Web Store): reload into it now instead of at the next restart.
chrome.runtime.onUpdateAvailable?.addListener(() => chrome.runtime.reload());
// The popup's "Verificar atualizações" and setting changes refresh the badge.
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area === 'sync' && changes.astralCometUpdatePrefs) void checkForUpdate().then(showBadge);
});

// Bid alerts (src/bid_alerts.ts): content scripts report each computed bid of a followed lot; notify on the crossing.
// The lot's link travels in the notification id: the browser may stop this worker long before the buyer clicks.
const NOTIFICATION_PREFIX = 'astral-bid|';
const watchQueue: BidReport[] = [];
let watching = false;

async function handleBid(report: BidReport) {
  const [prefs, local] = await Promise.all([
    storageGet<Record<string, unknown>>('sync', [BID_ALERTS_KEY]),
    storageGet<Record<string, unknown>>('local', [BID_WATCH_KEY]),
  ]);
  const raw = local.ok ? local.value?.[BID_WATCH_KEY] : undefined;
  const watch = (raw && typeof raw === 'object' ? raw : {}) as Record<string, WatchState>;
  const { state, message } = bidTransition(watch[report.key], report, Date.now());
  watch[report.key] = state;
  await storageSet('local', { [BID_WATCH_KEY]: pruneWatch(watch) });
  const enabled = !(prefs.ok && prefs.value?.[BID_ALERTS_KEY] === false);
  if (!message || !enabled || !chrome.notifications) return;
  const id = `${NOTIFICATION_PREFIX}${state.at}|${safeLotUrl(report.url) ?? ''}`;
  chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('dist/icons/128.png'), title: 'Leilão FIPE Helper', message, priority: 1 });
}

// One at a time: two tabs reporting together must not overwrite each other's watch state.
async function drain() {
  if (watching) return;
  watching = true;
  try {
    while (watchQueue.length) await handleBid(watchQueue.shift()!).catch(() => {});
  } finally {
    watching = false;
  }
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || !isBidReport(message)) return;
  watchQueue.push(message);
  void drain();
});
chrome.notifications?.onClicked.addListener(id => {
  if (!id.startsWith(NOTIFICATION_PREFIX)) return;
  const url = safeLotUrl(id.slice(id.indexOf('|', NOTIFICATION_PREFIX.length) + 1));
  if (url) void chrome.tabs.create({ url });
  chrome.notifications.clear(id);
});
