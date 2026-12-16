// Static preview only: an in-memory stand-in for the extension APIs so popup.html renders outside the browser extension.
(() => {
  const area = () => {
    const data = {};
    return {
      get(keys, cb) {
        let out = {};
        if (keys == null) out = { ...data };
        else if (typeof keys === 'string') { if (keys in data) out[keys] = data[keys]; }
        else if (Array.isArray(keys)) keys.forEach((k) => { if (k in data) out[k] = data[k]; });
        else Object.keys(keys).forEach((k) => { out[k] = k in data ? data[k] : keys[k]; });
        if (cb) { cb(out); return undefined; }
        return Promise.resolve(out);
      },
      set(items, cb) { Object.assign(data, items); if (cb) { cb(); return undefined; } return Promise.resolve(); },
      remove(keys, cb) { [].concat(keys).forEach((k) => delete data[k]); if (cb) { cb(); return undefined; } return Promise.resolve(); },
      clear(cb) { Object.keys(data).forEach((k) => delete data[k]); if (cb) { cb(); return undefined; } return Promise.resolve(); },
    };
  };
  const ev = () => ({ addListener() {}, removeListener() {}, hasListener() { return false; } });
  globalThis.chrome = {
    runtime: {
      id: 'preview', lastError: undefined,
      getManifest: () => ({ version: '1.0.0', name: 'Astral Comet' }),
      getURL: (p) => p, sendMessage: () => Promise.resolve(undefined), reload() {},
      onMessage: ev(), onUpdateAvailable: ev(),
    },
    storage: { sync: area(), local: area(), onChanged: ev() },
    tabs: { create() {}, query: () => Promise.resolve([]) },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
  };
})();
