import { checkForUpdate, getUpdatePrefs, showBadge } from './update_check';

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
