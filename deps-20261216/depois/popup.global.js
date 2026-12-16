"use strict";
(() => {
  // src/storage.ts
  var StorageError = class extends Error {
    constructor(message = "Storage operation failed") {
      super(message);
      this.name = "StorageError";
    }
  };
  function isContextInvalidated() {
    try {
      return !globalThis.chrome?.runtime?.id;
    } catch {
      return true;
    }
  }
  function toStorageError(err) {
    return err instanceof StorageError ? err : new StorageError(err?.message || "Storage error");
  }
  function callStorage(call, requireResult) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (result) => {
        if (settled) return;
        settled = true;
        const lastErr = globalThis.chrome?.runtime?.lastError;
        if (lastErr) {
          reject(new StorageError(typeof lastErr === "string" ? lastErr : lastErr.message || "Storage error"));
        } else if (requireResult && result === void 0) {
          reject(new StorageError("Storage returned undefined"));
        } else {
          resolve(result);
        }
      };
      const fail = (err) => {
        if (settled) return;
        settled = true;
        reject(toStorageError(err));
      };
      try {
        const maybePromise = call(done);
        if (maybePromise && typeof maybePromise.then === "function") {
          maybePromise.then(done).catch(fail);
        }
      } catch (err) {
        fail(err);
      }
    });
  }
  async function storageGet(area, keys) {
    if (isContextInvalidated()) {
      return { ok: false, error: new StorageError("Extension context invalidated") };
    }
    const storageArea = globalThis.chrome?.storage?.[area];
    if (!storageArea) {
      return { ok: false, error: new StorageError("Storage area unavailable") };
    }
    try {
      const value = await callStorage((done) => storageArea.get(keys, done), true);
      return { ok: true, value };
    } catch (err) {
      console.warn(`[storageGet] ${err?.name || "Error"}`);
      return { ok: false, error: toStorageError(err) };
    }
  }
  async function storageSet(area, items) {
    if (isContextInvalidated()) {
      return { ok: false, error: new StorageError("Extension context invalidated") };
    }
    const storageArea = globalThis.chrome?.storage?.[area];
    if (!storageArea) {
      return { ok: false, error: new StorageError("Storage area unavailable") };
    }
    try {
      await callStorage((done) => storageArea.set(items, () => done()), false);
      return { ok: true };
    } catch (err) {
      console.warn(`[storageSet] ${err?.name || "Error"}`);
      return { ok: false, error: toStorageError(err) };
    }
  }
  async function storageRemove(area, keys) {
    if (isContextInvalidated()) {
      return { ok: false, error: new StorageError("Extension context invalidated") };
    }
    const storageArea = globalThis.chrome?.storage?.[area];
    if (!storageArea) {
      return { ok: false, error: new StorageError("Storage area unavailable") };
    }
    try {
      await callStorage((done) => storageArea.remove(keys, () => done()), false);
      return { ok: true };
    } catch (err) {
      console.warn(`[storageRemove] ${err?.name || "Error"}`);
      return { ok: false, error: toStorageError(err) };
    }
  }

  // src/settings.ts
  var DEFAULTS = {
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
    targetMargin: 0
  };
  var AUTO_LOOKUP_KEY = "astralCometAutoLookup";
  var TOKEN_KEY = "fipeToken";
  var DISABLED_SITES_KEY = "disabledSites";
  var SITE_FEES_KEY = "siteFees";
  var SITE_FEE_FIELDS = ["commissionRate", "adminFee", "logisticsFee", "towing"];
  var FEE_KEYS = Object.keys(DEFAULTS);
  function cleanSiteFees(value) {
    const out = {};
    if (!value || typeof value !== "object") return out;
    for (const [site, fees] of Object.entries(value)) {
      if (!fees || typeof fees !== "object") continue;
      const clean = {};
      for (const f of SITE_FEE_FIELDS) {
        const v = fees[f];
        if (typeof v === "number" && Number.isFinite(v) && v >= 0) clean[f] = f === "commissionRate" ? Math.min(v, 100) : v;
      }
      if (Object.keys(clean).length) out[site] = clean;
    }
    return out;
  }
  function setStored(values) {
    return storageSet("sync", values);
  }
  async function getToken() {
    const local = await storageGet("local", [TOKEN_KEY]);
    const own = local.ok && local.value ? local.value[TOKEN_KEY] : void 0;
    if (typeof own === "string") return own.trim();
    const res = await storageGet("sync", [TOKEN_KEY]);
    const legacy = res.ok && res.value ? res.value[TOKEN_KEY] : void 0;
    if (typeof legacy !== "string") return "";
    const token = legacy.trim();
    if ((await storageSet("local", { [TOKEN_KEY]: token })).ok) await storageRemove("sync", [TOKEN_KEY]);
    return token;
  }
  async function setToken(token) {
    const res = await storageSet("local", { [TOKEN_KEY]: token.trim() });
    if (res.ok) await storageRemove("sync", [TOKEN_KEY]);
    return res;
  }
  async function getDisabledSites() {
    const res = await storageGet("sync", [DISABLED_SITES_KEY]);
    const v = res.ok && res.value ? res.value[DISABLED_SITES_KEY] : void 0;
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  }
  var BACKUP_KEYS = [...FEE_KEYS, AUTO_LOOKUP_KEY, DISABLED_SITES_KEY, SITE_FEES_KEY];
  function parseBackup(json) {
    let data;
    try {
      data = JSON.parse(json);
    } catch {
      return null;
    }
    if (!data || typeof data !== "object") return null;
    const src = data.settings ?? data;
    if (!src || typeof src !== "object") return null;
    const out = {};
    for (const k of FEE_KEYS) {
      const v = src[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
    }
    if (typeof src[AUTO_LOOKUP_KEY] === "boolean") out[AUTO_LOOKUP_KEY] = src[AUTO_LOOKUP_KEY];
    if (Array.isArray(src[DISABLED_SITES_KEY])) out[DISABLED_SITES_KEY] = src[DISABLED_SITES_KEY].filter((x) => typeof x === "string");
    if (src[SITE_FEES_KEY] !== void 0) out[SITE_FEES_KEY] = cleanSiteFees(src[SITE_FEES_KEY]);
    return Object.keys(out).length ? out : null;
  }
  async function exportBackup() {
    const res = await storageGet("sync", [...BACKUP_KEYS]);
    const settings = res.ok && res.value ? res.value : {};
    return JSON.stringify({ app: "astral-comet", exportedAt: (/* @__PURE__ */ new Date()).toISOString(), settings }, null, 2);
  }

  // src/persistent_cache.ts
  var FRESH_MS = 3 * 24 * 3600 * 1e3;
  var REFERENCE_CHECK_MS = 12 * 3600 * 1e3;
  var STALE_MAX_MS = 45 * 24 * 3600 * 1e3;
  var COOLDOWN_MS = 5 * 60 * 1e3;
  var PREFIX = "fipe-cache:";
  var COOLDOWN_KEY = `${PREFIX}cooldown`;
  var REFERENCE_KEY = `${PREFIX}reference`;
  var USAGE_KEY = `${PREFIX}usage`;
  function chromeBackend() {
    const area = globalThis.chrome?.storage?.local;
    return area ?? null;
  }
  var localDay = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  async function readUsage(backend, now = Date.now()) {
    const empty = { day: localDay(now), anon: 0, token: 0 };
    try {
      const raw = (await backend.get([USAGE_KEY]))[USAGE_KEY];
      return raw?.day === empty.day ? { ...empty, anon: raw.anon || 0, token: raw.token || 0 } : empty;
    } catch {
      return empty;
    }
  }

  // src/sites.ts
  var SITES = [
    {
      id: "freitas",
      name: "Freitas Leiloeiro",
      domains: ["freitasleiloeiro.com.br"],
      detail: /LoteDetalhes/i,
      lotLink: /LoteDetalhes/i,
      cards: [".cardlote", ".cardLote", '[class*="cardLote"]', '[class*="card-lote"]'],
      titles: [".cardLote-descVeic", '[class*="descVeic"]', '[class*="Descricao"]', '[class*="descricao"]', 'div[style*="text-align:justify"]'],
      bids: ["#hdMaiorLance", "#dvMaiorLance", '[id*="MaiorLance"]', '[class*="MaiorLance"]'],
      fees: ["ul.small.text-secondary"],
      commission: 5
    },
    {
      id: "copart",
      name: "Copart Brasil",
      domains: ["copart.com.br"],
      detail: /\/lot\/\d+/i,
      lotLink: /\/lot\/\d+/i,
      cards: ['[data-uname*="lotsearch"]', 'tr[class*="lot"]', '[class*="lot-card"]', '[class*="search-result"]'],
      titles: ['[data-uname="lotdetailTitle"]', "h1.title", '[class*="lot-title"]', '[data-uname*="lotsearchLotmodel"]', "h1"],
      bids: ['[data-uname*="lotdetailCurrentbid"]', '[data-uname*="CurrentBid"]', '[class*="bid-price"]', '[class*="current-bid"]'],
      commission: 5
    },
    {
      id: "superbid",
      name: "Superbid",
      domains: ["superbid.net", "superbid.com.br"],
      detail: /\/oferta\//i,
      lotLink: /\/oferta\//i,
      cards: ['[class*="offer-card"]', '[class*="OfferCard"]', '[class*="card-offer"]', '[data-testid*="offer"]'],
      titles: ['[class*="offer-title"]', '[class*="OfferTitle"]', "h1", "h2", "h3"],
      bids: ['[class*="current-bid"]', '[class*="CurrentBid"]', '[class*="offer-price"]', '[class*="price"]'],
      commission: 5
    },
    {
      id: "sodre",
      name: "Sodr\xE9 Santoro",
      domains: ["sodresantoro.com.br"],
      detail: /\/lote(?:s)?\/\d+|\/lote\/|[?&]lote=/i,
      lotLink: /\/lote/i,
      cards: ['[class*="card-lote"]', '[class*="lote-card"]', '[class*="lot-card"]', '[class*="card"]'],
      titles: ['[class*="lote-titulo"]', '[class*="lot-title"]', '[class*="titulo"]', "h1", "h2", "h3"],
      bids: ['[class*="lance-atual"]', '[class*="maior-lance"]', '[class*="lance"]'],
      commission: 5
    },
    {
      id: "mega",
      name: "Mega Leil\xF5es",
      domains: ["megaleiloes.com.br"],
      detail: /-[a-z]?\d{4,}(?:[/?#]|$)/i,
      lotLink: /\/(?:veiculos|carros|motos|caminhoes)\/.*-[a-z]?\d{4,}/i,
      cards: [".card", '[class*="card"]'],
      titles: [".card-title", '[class*="card-title"]', ".section-header h1", "h1"],
      bids: [".card-instance-value", '[class*="instance-value"]', '[class*="value"]', '[class*="lance"]'],
      commission: 5
    },
    {
      id: "vip",
      name: "VIP Leil\xF5es",
      domains: ["vipleiloes.com.br"],
      detail: /\/(?:evento\/)?(?:lote|detalhe)/i,
      lotLink: /\/(?:lote|detalhe)/i,
      cards: ['[class*="card-anuncio"]', '[class*="card-lote"]', '[class*="card"]'],
      titles: ['[class*="anuncio-titulo"]', '[class*="titulo"]', "h1", "h2", "h3", "h4"],
      bids: ['[class*="lance-atual"]', '[class*="valor-atual"]', '[class*="lance"]', '[class*="valor"]'],
      commission: 5
    },
    {
      id: "zukerman",
      name: "Zukerman Leil\xF5es",
      domains: ["zukerman.com.br"],
      detail: /\/lote\/|\/lotes\/\d+/i,
      lotLink: /\/lote/i,
      cards: ['[class*="card-lote"]', '[class*="lote"]', '[class*="card"]'],
      titles: ['[class*="titulo"]', "h1", "h2", "h3"],
      bids: ['[class*="lance"]', '[class*="valor"]'],
      commission: 5
    },
    {
      id: "palacio",
      name: "Pal\xE1cio dos Leil\xF5es",
      domains: ["palaciodosleiloes.com.br"],
      detail: /lotem?\.php|[?&]cl=\d+/i,
      lotLink: /lotem?\.php|[?&]cl=\d+/i,
      cards: ['[class*="lote"]', '[class*="card"]'],
      titles: ['[class*="quebraln"]', '[class*="titulo"]', "h1", "h2", "h3", "h4", "h5"],
      bids: ['[class*="lance"]', '[class*="valor"]'],
      commission: 5
    },
    {
      id: "parque",
      name: "Parque dos Leil\xF5es",
      domains: ["parquedosleiloes.com.br"],
      detail: /\/lote\//i,
      lotLink: /\/lote\//i,
      cards: ['[class*="auction-card"]', '[class*="lote"]', '[class*="card"]'],
      titles: ['[class*="title"]', '[class*="titulo"]', "h1", "h2", "h3"],
      bids: ['[class*="bid"]', '[class*="lance"]', '[class*="valor"]'],
      commission: 5
    },
    {
      id: "pestana",
      name: "Pestana Leil\xF5es",
      domains: ["pestanaleiloes.com.br"],
      detail: /\/lotes?\/\d+|\/lote\//i,
      lotLink: /\/lote/i,
      cards: ['[class*="lote"]', '[class*="card"]'],
      titles: ['[class*="titulo"]', '[class*="title"]', "h1", "h2", "h3"],
      bids: ['[class*="lance"]', '[class*="valor"]'],
      commission: 5
    },
    {
      id: "leilo",
      name: "Leilo",
      domains: ["leilo.com.br"],
      detail: /\/leilao\/[^/]+\/lote\/|\/lote\//i,
      lotLink: /\/lote\//i,
      cards: ['[class*="card"]', "article"],
      titles: ['[class*="title"]', "h1", "h2", "h3"],
      bids: ['[class*="bid"]', '[class*="lance"]', '[class*="price"]'],
      commission: 5
    },
    {
      id: "kronberg",
      name: "Kronberg Leil\xF5es",
      domains: ["kronbergleiloes.com.br"],
      lotLink: /\/lote|\/item/i,
      cards: ['[class*="lote"]', '[class*="card"]'],
      titles: ['[class*="titulo"]', "h1", "h2", "h3"],
      bids: ['[class*="lance"]', '[class*="valor"]'],
      commission: 5
    },
    {
      id: "sato",
      name: "Sato Leil\xF5es",
      domains: ["satoleiloes.com.br"],
      lotLink: /\/lote|\/item/i,
      cards: ['[class*="lote"]', '[class*="card"]'],
      titles: ['[class*="titulo"]', "h1", "h2", "h3"],
      bids: ['[class*="lance"]', '[class*="valor"]'],
      commission: 5
    },
    {
      id: "judiciais",
      name: "Leil\xF5es Judiciais",
      domains: ["leiloesjudiciais.com.br"],
      lotLink: /\/lote|\/item/i,
      cards: ['[class*="lote"]', '[class*="card"]'],
      titles: ['[class*="titulo"]', "h1", "h2", "h3"],
      bids: ['[class*="lance"]', '[class*="valor"]'],
      commission: 5
    }
  ];
  function siteForHost(hostname) {
    const host = hostname.toLowerCase().replace(/\.$/, "");
    return SITES.find((s) => s.domains.some((d) => host === d || host.endsWith(`.${d}`))) ?? null;
  }
  function siteById(id) {
    return SITES.find((s) => s.id === id) ?? null;
  }

  // src/lot_store.ts
  var LOT_PREFIX = "lot:";
  var MAX_NOTE = 2e3;
  var CHECKLIST = [
    { id: "edital", label: 'Li o edital (taxas, prazos, "conservado" ou "sucata")' },
    { id: "debts", label: "Consultei d\xE9bitos e restri\xE7\xF5es (Detran, Fazenda, Renajud)" },
    { id: "yard", label: "Vistoriei o ve\xEDculo no p\xE1tio" },
    { id: "auctioneer", label: "Leiloeira credenciada no Detran e leiloeiro na Junta Comercial" },
    { id: "docs", label: "Conferi documenta\xE7\xE3o e prazo de transfer\xEAncia" },
    { id: "cash", label: "Tenho o valor \xE0 vista reservado" }
  ];
  var finite = (v) => typeof v === "number" && Number.isFinite(v);
  function sanitizeSnapshot(raw) {
    if (!raw || typeof raw !== "object") return void 0;
    const r = raw;
    if (!finite(r.fipe) || r.fipe <= 0 || !finite(r.bid) || r.bid < 0 || !finite(r.maxBid) || r.maxBid < 0 || !finite(r.profit) || !finite(r.at)) return void 0;
    return { fipe: r.fipe, bid: r.bid, maxBid: r.maxBid, profit: r.profit, site: typeof r.site === "string" ? r.site.slice(0, 40) : "", at: r.at };
  }
  var slack = (snap) => snap.maxBid - snap.bid;
  function safeLotUrl(url) {
    try {
      const u = new URL(url);
      return u.protocol === "https:" && siteForHost(u.hostname) ? u.href : null;
    } catch {
      return null;
    }
  }
  function emptyRecord(url, title) {
    return { url, title, fav: false, target: 0, checks: [], note: "", savedAt: 0 };
  }
  function sanitize(raw, fallback) {
    const r = raw && typeof raw === "object" ? raw : {};
    const known = new Set(CHECKLIST.map((c) => c.id));
    const target = typeof r.target === "number" && Number.isFinite(r.target) && r.target > 0 ? r.target : 0;
    return {
      url: typeof r.url === "string" ? r.url : fallback.url,
      title: typeof r.title === "string" ? r.title.slice(0, 200) : fallback.title,
      fav: r.fav === true,
      target,
      checks: Array.isArray(r.checks) ? [...new Set(r.checks.filter((c) => typeof c === "string" && known.has(c)))] : [],
      note: typeof r.note === "string" ? r.note.slice(0, MAX_NOTE) : "",
      savedAt: typeof r.savedAt === "number" ? r.savedAt : 0,
      ...sanitizeSnapshot(r.snap) ? { snap: sanitizeSnapshot(r.snap) } : {}
    };
  }
  var isBlank = (r) => !r.fav && r.target === 0 && r.checks.length === 0 && r.note.trim() === "";
  var LotStore = class _LotStore {
    constructor(backend, now = Date.now) {
      this.backend = backend;
      this.now = now;
    }
    backend;
    now;
    static fromChrome() {
      const backend = chromeBackend();
      return backend ? new _LotStore(backend) : null;
    }
    async get(key, url, title) {
      const fallback = emptyRecord(url, title);
      try {
        return sanitize((await this.backend.get([key]))[key], fallback);
      } catch {
        return fallback;
      }
    }
    /** Saves the record. The stamp lets the writer recognise its own change event and ignore it. */
    async save(key, record, savedAt = this.now()) {
      try {
        await this.backend.set({ [key]: { ...record, savedAt } });
      } catch {
      }
    }
    /** Records the buyer follows (favorite or a target bid): those get the popup row and bid alerts. */
    static followed(r) {
      return r.fav || r.target > 0;
    }
    async favorites() {
      try {
        const all = await this.backend.get(null);
        return Object.entries(all).filter(([key]) => key.startsWith(LOT_PREFIX)).map(([key, raw]) => ({ key, ...sanitize(raw, emptyRecord("", key)) })).filter((r) => r.fav).sort((a, b) => b.savedAt - a.savedAt);
      } catch {
        return [];
      }
    }
    /** Drops the favorite flag; a record with nothing else in it is removed instead of left empty. */
    async unfavorite(key) {
      const current = { ...await this.get(key, "", ""), fav: false };
      try {
        if (isBlank(current)) await this.backend.remove([key]);
        else await this.backend.set({ [key]: { ...current, savedAt: this.now() } });
      } catch {
      }
    }
  };

  // src/bid_alerts.ts
  var BID_ALERTS_KEY = "bidAlerts";
  var brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

  // src/update_check.ts
  var RELEASES_API = "https://api.github.com/repos/juninmd/leilao-helper/releases/latest";
  var UPDATE_KEY = "astralCometUpdate";
  var UPDATE_PREFS_KEY = "astralCometUpdatePrefs";
  var CHECK_EVERY_MS = 12 * 60 * 60 * 1e3;
  var UPDATE_ATTEMPT_KEY = "astralCometUpdateAttempt";
  var RETRY_AFTER_FAILURE_MS = 60 * 60 * 1e3;
  var DOWNLOAD_PREFIX = "https://github.com/juninmd/leilao-helper/releases/download/";
  var NOTES_MAX = 1500;
  async function getUpdatePrefs() {
    const res = await storageGet("sync", [UPDATE_PREFS_KEY]);
    const v = res.ok ? res.value?.[UPDATE_PREFS_KEY] : void 0;
    return { auto: typeof v?.auto === "boolean" ? v.auto : true, skipped: typeof v?.skipped === "string" ? v.skipped : void 0 };
  }
  async function setUpdatePrefs(patch) {
    const next = { ...await getUpdatePrefs(), ...patch };
    await storageSet("sync", { [UPDATE_PREFS_KEY]: next });
    return next;
  }
  function pickAssets(assets) {
    const out = {};
    if (!Array.isArray(assets)) return out;
    for (const a of assets) {
      const url = a?.browser_download_url;
      const name = typeof a?.name === "string" ? a.name : "";
      if (typeof url !== "string" || !url.startsWith(DOWNLOAD_PREFIX)) continue;
      if (!out.chrome && /-chrome\.zip$/i.test(name)) out.chrome = url;
      if (!out.firefox && /-firefox\.xpi$/i.test(name)) out.firefox = url;
    }
    return out;
  }
  function cleanNotes(body) {
    if (typeof body !== "string") return void 0;
    const text = body.replace(/<!--[\s\S]*?-->/g, "").replace(/\r\n/g, "\n").replace(/^#{1,6}\s+/gm, "").replace(/^[ \t]*[-*][ \t]+/gm, "\u2022 ").replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
    if (!text) return void 0;
    return text.length > NOTES_MAX ? `${text.slice(0, NOTES_MAX).trimEnd()}\u2026` : text;
  }
  function versionFromTag(tag) {
    if (typeof tag !== "string") return null;
    const m = tag.trim().match(/^v?(\d+(?:\.\d+){1,3})$/);
    return m ? m[1] : null;
  }
  function compareVersions(a, b) {
    const x = a.split(".").map(Number);
    const y = b.split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] ?? 0) - (y[i] ?? 0);
      if (d !== 0) return d > 0 ? 1 : -1;
    }
    return 0;
  }
  function currentVersion() {
    return globalThis.chrome?.runtime?.getManifest?.().version ?? "0.0.0";
  }
  var statusOf = (info, current, skipped) => {
    const available = compareVersions(info.latest, current) > 0;
    return { ...info, current, available, skipped: available && skipped === info.latest };
  };
  async function checkForUpdate(opts = {}) {
    const now = opts.now ?? Date.now();
    const current = currentVersion();
    const { skipped } = await getUpdatePrefs();
    const status = (info, cur) => statusOf(info, cur, skipped);
    const cached = await storageGet("local", [UPDATE_KEY, UPDATE_ATTEMPT_KEY]);
    const prev = cached.ok ? cached.value?.[UPDATE_KEY] : void 0;
    const usable = prev && typeof prev.latest === "string" ? prev : void 0;
    const failedAt = cached.ok ? cached.value?.[UPDATE_ATTEMPT_KEY] : void 0;
    const fallback = () => usable ? status(usable, current) : null;
    if (!opts.force && usable && now - usable.checkedAt < CHECK_EVERY_MS) return status(usable, current);
    if (!opts.force && typeof failedAt === "number" && now - failedAt >= 0 && now - failedAt < RETRY_AFTER_FAILURE_MS) return fallback();
    const failed = async () => {
      await storageSet("local", { [UPDATE_ATTEMPT_KEY]: now });
      return fallback();
    };
    try {
      const res = await (opts.fetchImpl ?? fetch)(RELEASES_API, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" });
      if (!res.ok) return await failed();
      const body = await res.json();
      const latest = versionFromTag(body.tag_name);
      if (!latest || body.draft || body.prerelease) return await failed();
      const info = {
        latest,
        url: typeof body.html_url === "string" && body.html_url.startsWith("https://github.com/") ? body.html_url : "https://github.com/juninmd/leilao-helper/releases/latest",
        checkedAt: now,
        notes: cleanNotes(body.body),
        assets: pickAssets(body.assets),
        publishedAt: typeof body.published_at === "string" ? body.published_at : void 0
      };
      await storageSet("local", { [UPDATE_KEY]: info, [UPDATE_ATTEMPT_KEY]: 0 });
      return status(info, current);
    } catch {
      return await failed();
    }
  }
  function showBadge(s) {
    const action = globalThis.chrome?.action;
    if (!action) return;
    const show = Boolean(s?.available && !s.skipped);
    try {
      void action.setBadgeText({ text: show ? "\u2191" : "" });
      if (show) void action.setBadgeBackgroundColor({ color: "#9d8cff" });
      void action.setTitle({ title: show ? `Astral Comet: vers\xE3o ${s.latest} dispon\xEDvel` : "Configura\xE7\xF5es" });
    } catch {
    }
  }
  async function applyUpdate() {
    const runtime = globalThis.chrome?.runtime;
    if (!runtime?.requestUpdateCheck) return "manual";
    try {
      const result = await new Promise((resolve) => {
        const maybe = runtime.requestUpdateCheck((status2) => resolve(status2));
        if (maybe && typeof maybe.then === "function") maybe.then(resolve, () => resolve(null));
      });
      const status = typeof result === "string" ? result : result?.status;
      return status === "update_available" ? "installing" : "manual";
    } catch {
      return "manual";
    }
  }

  // src/popup_extras.ts
  var DAILY_LIMIT = { anon: 500, token: 1e3 };
  var brl2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  var brl0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  var when = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  async function renderQuota() {
    const backend = chromeBackend();
    const text = document.getElementById("quotaText");
    const fill = document.getElementById("quotaFill");
    const hint = document.getElementById("quotaHint");
    if (!backend || !text || !fill || !hint) return;
    const [usage, token] = await Promise.all([readUsage(backend), getToken()]);
    const used = token ? usage.token : usage.anon;
    const limit = token ? DAILY_LIMIT.token : DAILY_LIMIT.anon;
    const ratio = Math.min(used / limit, 1);
    text.textContent = `Consultas hoje: ${used} de ${limit} (aprox.)`;
    fill.style.setProperty("--p", ratio.toFixed(3));
    fill.classList.toggle("high", ratio >= 0.8);
    const pct = document.getElementById("quotaPct");
    if (pct) pct.textContent = `${Math.round(ratio * 100)}%`;
    hint.textContent = ratio >= 0.8 && !token ? "Perto do limite. Cadastre um token gratuito em fipe.api.br para dobrar a cota." : "Contagem desta extens\xE3o; respostas j\xE1 guardadas n\xE3o gastam cota.";
  }
  async function renderFavorites() {
    const store = LotStore.fromChrome();
    const list = document.getElementById("favList");
    const empty = document.getElementById("favEmpty");
    if (!store || !list || !empty) return;
    const sort = document.getElementById("favSort")?.value ?? "recent";
    const favorites = sortFavorites(await store.favorites(), sort === "slack" ? "slack" : "recent");
    list.replaceChildren(...favorites.map((fav) => {
      const item = document.createElement("li");
      const href = safeLotUrl(fav.url);
      const title = document.createElement(href ? "a" : "span");
      title.textContent = fav.title || "Lote sem t\xEDtulo";
      if (title instanceof HTMLAnchorElement && href) {
        title.href = href;
        title.target = "_blank";
        title.rel = "noopener noreferrer";
      }
      const parts = [title];
      const site = fav.snap?.site ? siteById(fav.snap.site) : href ? siteForHost(new URL(href).hostname) : null;
      if (site || fav.snap) {
        const line = document.createElement("span");
        line.className = "site";
        line.textContent = [site?.name, fav.snap ? `calculado em ${when.format(fav.snap.at)}` : ""].filter(Boolean).join(" \xB7 ");
        parts.push(line);
      }
      if (fav.snap) {
        const snap = document.createElement("span");
        snap.className = "snap";
        for (const [label, value] of [["FIPE", fav.snap.fipe], ["Lance", fav.snap.bid], ["Lance m\xE1x.", fav.snap.maxBid]]) {
          const cell = document.createElement("span");
          const b = document.createElement("b");
          b.textContent = label === "Lance m\xE1x." && value <= 0 ? "Invi\xE1vel" : brl0.format(value);
          cell.append(label, b);
          snap.append(cell);
        }
        parts.push(snap);
        const gap = slack(fav.snap);
        const status = document.createElement("span");
        const overTarget = fav.target > 0 && fav.snap.bid > fav.target;
        status.className = `slack ${gap < 0 || fav.snap.maxBid <= 0 ? "bad" : overTarget ? "warn" : "good"}`;
        status.textContent = fav.snap.maxBid <= 0 ? "\u25BC Custos fixos acima da FIPE" : gap >= 0 ? `\u25B2 Folga de ${brl0.format(gap)}${overTarget ? ` \xB7 passou do seu alvo de ${brl0.format(fav.target)}` : ""}` : `\u25BC Lance passou ${brl0.format(-gap)} do m\xE1ximo`;
        parts.push(status);
      }
      const meta = document.createElement("span");
      meta.className = "meta";
      const checked = `${fav.checks.length}/${CHECKLIST.length} itens do checklist`;
      meta.textContent = fav.target ? `Alvo ${brl2.format(fav.target)} \xB7 ${checked}` : checked;
      const bar = document.createElement("span");
      bar.className = "bar";
      bar.setAttribute("aria-hidden", "true");
      const fill = document.createElement("i");
      fill.style.width = `${Math.round(fav.checks.length / CHECKLIST.length * 100)}%`;
      fill.classList.toggle("full", fav.checks.length === CHECKLIST.length);
      bar.append(fill);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remover";
      remove.setAttribute("aria-label", `Remover dos favoritos: ${title.textContent}`);
      remove.addEventListener("click", () => {
        void store.unfavorite(fav.key).then(renderFavorites);
      });
      item.append(...parts, meta, bar, remove);
      return item;
    }));
    empty.hidden = favorites.length > 0;
    const count = document.getElementById("favCount");
    if (count) count.textContent = favorites.length ? `\xB7 ${favorites.length}` : "";
  }
  function sortFavorites(favs, by) {
    if (by === "recent") return favs;
    const key = (r) => r.snap && r.snap.maxBid > 0 ? slack(r.snap) : -Infinity;
    return [...favs].sort((a, b) => key(b) - key(a));
  }
  function bindFavorites() {
    document.getElementById("favSort")?.addEventListener("change", () => void renderFavorites());
    const box = document.getElementById("bidAlerts");
    if (!box) return;
    void storageGet("sync", [BID_ALERTS_KEY]).then((res) => {
      box.checked = !(res.ok && res.value?.[BID_ALERTS_KEY] === false);
    });
    box.addEventListener("change", () => {
      void setStored({ [BID_ALERTS_KEY]: box.checked });
    });
  }
  var isFirefox = () => /firefox/i.test(navigator.userAgent);
  var lastStatus = null;
  function showUpdate(s) {
    lastStatus = s;
    const banner = document.getElementById("updateBanner");
    const title = document.getElementById("updateTitle");
    const how = document.getElementById("updateHow");
    const link = document.getElementById("updateLink");
    const statusEl = document.getElementById("updateStatus");
    if (statusEl) statusEl.textContent = !s ? "sem informa\xE7\xE3o de vers\xF5es" : s.available ? `${s.latest} dispon\xEDvel${s.skipped ? " (ignorada)" : ""}` : "voc\xEA est\xE1 na vers\xE3o mais recente";
    if (!banner || !title || !how || !link) return;
    banner.hidden = !s?.available || s.skipped;
    if (!s?.available) return;
    title.textContent = `Vers\xE3o ${s.latest} dispon\xEDvel`;
    const firefox = isFirefox();
    how.textContent = firefox ? "O Firefox instala sozinho; Instalar agora antecipa." : "Baixe o .zip, extraia por cima da pasta da extens\xE3o e recarregue.";
    link.href = (firefox ? s.assets?.firefox : s.assets?.chrome) ?? s.url;
    link.textContent = (firefox ? s.assets?.firefox : s.assets?.chrome) ? "Baixar" : "Ver vers\xE3o";
    const page = document.getElementById("releasePage");
    if (page) page.hidden = !(firefox ? s.assets?.firefox : s.assets?.chrome);
    const notesBox = document.getElementById("updateNotesBox");
    const notes = document.getElementById("updateNotes");
    if (notesBox && notes) {
      notes.textContent = s.notes ?? "";
      notesBox.hidden = !s.notes;
    }
  }
  function bindUpdateButtons() {
    const msg = (text) => {
      const el = document.getElementById("updateMsg");
      if (el) el.textContent = text;
    };
    const once = (id, fn) => {
      const b = document.getElementById(id);
      if (b && !b.dataset.bound) {
        b.dataset.bound = "true";
        fn(b);
      }
    };
    once("installUpdate", (b) => b.addEventListener("click", async () => {
      b.disabled = true;
      msg("Pedindo a atualiza\xE7\xE3o ao navegador\u2026");
      const result = await applyUpdate();
      msg(result === "installing" ? "Baixando. A extens\xE3o recarrega sozinha em instantes." : isFirefox() ? "O Firefox ainda n\xE3o liberou. Baixe o .xpi e arraste para o Firefox." : "Este Chrome n\xE3o atualiza extens\xF5es fora da loja: baixe o .zip, extraia por cima da pasta e clique em Recarregar extens\xE3o (aba API).");
      b.disabled = false;
    }));
    once("skipUpdate", (b) => b.addEventListener("click", async () => {
      if (!lastStatus) return;
      await setUpdatePrefs({ skipped: lastStatus.latest });
      const s = { ...lastStatus, skipped: true };
      showUpdate(s);
      showBadge(s);
    }));
    once("releasePage", (b) => b.addEventListener("click", () => {
      window.open(lastStatus?.url ?? "https://github.com/juninmd/leilao-helper/releases/latest", "_blank", "noopener");
    }));
  }
  async function renderUpdate() {
    const version = document.getElementById("versionText");
    if (version) version.textContent = currentVersion();
    bindUpdateButtons();
    const button = document.getElementById("checkUpdate");
    if (button && !button.dataset.bound) {
      button.dataset.bound = "true";
      button.addEventListener("click", async () => {
        button.disabled = true;
        const statusEl = document.getElementById("updateStatus");
        if (statusEl) statusEl.textContent = "verificando\u2026";
        const prefs = await getUpdatePrefs();
        if (prefs.skipped) await setUpdatePrefs({ skipped: void 0 });
        const s2 = await checkForUpdate({ force: true });
        showUpdate(s2);
        showBadge(s2);
        button.disabled = false;
      });
    }
    const s = await checkForUpdate();
    showUpdate(s);
    showBadge(s);
  }
  function bindUpdatePrefs() {
    const box = document.getElementById("autoUpdate");
    if (box) {
      void getUpdatePrefs().then((p) => {
        box.checked = p.auto;
      });
      box.addEventListener("change", () => {
        void setUpdatePrefs({ auto: box.checked });
      });
    }
    document.getElementById("reloadExt")?.addEventListener("click", () => globalThis.chrome?.runtime?.reload?.());
  }
  async function renderSites() {
    const list = document.getElementById("siteList");
    if (!list) return;
    const [disabled, stored] = await Promise.all([getDisabledSites(), storageGet("sync", [SITE_FEES_KEY])]);
    const fees = cleanSiteFees(stored.ok ? stored.value?.[SITE_FEES_KEY] : void 0);
    list.replaceChildren(...SITES.map((site) => {
      const item = document.createElement("li");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.id = `site-${site.id}`;
      box.checked = !disabled.includes(site.id);
      box.addEventListener("change", async () => {
        const now = new Set(await getDisabledSites());
        if (box.checked) now.delete(site.id);
        else now.add(site.id);
        await setStored({ [DISABLED_SITES_KEY]: [...now] });
      });
      const label = document.createElement("label");
      label.htmlFor = box.id;
      label.textContent = site.name;
      const domain = document.createElement("span");
      domain.className = "domain";
      domain.textContent = site.domains[0];
      label.append(domain);
      const own = document.createElement("span");
      own.className = "own";
      own.textContent = "taxas pr\xF3prias";
      own.hidden = !fees[site.id];
      item.append(box, label, own);
      return item;
    }));
  }
  function bindBackup(onImported) {
    const hint = document.getElementById("backupHint");
    const say = (t) => {
      if (hint) hint.textContent = t;
    };
    document.getElementById("exportSettings")?.addEventListener("click", async () => {
      const blob = new Blob([await exportBackup()], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `astral-comet-config-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
      say("Arquivo exportado.");
    });
    const file = document.getElementById("importFile");
    document.getElementById("importSettings")?.addEventListener("click", () => file?.click());
    file?.addEventListener("change", async () => {
      const f = file.files?.[0];
      file.value = "";
      if (!f) return;
      const values = parseBackup(await f.text());
      if (!values) {
        say("Arquivo inv\xE1lido: nada foi alterado.");
        return;
      }
      const res = await setStored(values);
      say(res.ok ? "Configura\xE7\xF5es importadas." : "N\xE3o foi poss\xEDvel importar. Tente novamente.");
      if (res.ok) onImported();
    });
  }

  // src/lib.ts
  function calculate(fipe, bid, settings, pageFees = {}) {
    const commissionRate = pageFees.commissionRate ?? settings.commissionRate;
    const commission = bid * commissionRate;
    const adminFee = pageFees.adminFee ?? settings.adminFee;
    const logisticsFee = pageFees.logisticsFee ?? settings.logisticsFee;
    const ipvaFee = pageFees.ipvaPaid ? 0 : settings.ipvaFee;
    const fixedCosts = adminFee + logisticsFee + settings.extraCosts + settings.atpvFee + settings.towing + ipvaFee;
    const totalCost = bid + commission + fixedCosts;
    const resaleValue = fipe * (1 - (settings.resaleDiscount ?? 0));
    const profit = resaleValue - totalCost;
    const costLimit = resaleValue / (1 + (settings.targetMargin ?? 0));
    const maxBid = Math.max(0, Math.floor((costLimit - fixedCosts) / (1 + commissionRate) * 100) / 100);
    const profitPercentage = totalCost > 0 ? profit / totalCost * 100 : 0;
    return {
      fipeValue: fipe,
      resaleValue,
      targetMargin: settings.targetMargin ?? 0,
      bidValue: bid,
      commission,
      commissionRate,
      adminFee,
      logisticsFee,
      extraCosts: settings.extraCosts,
      atpvFee: settings.atpvFee,
      towing: settings.towing,
      ipvaFee,
      totalCost,
      maxBid,
      profit,
      profitPercentage
    };
  }

  // src/popup.ts
  var fields = ["commissionRate", "adminFee", "logisticsFee", "towing", "extraCosts", "resaleDiscount", "targetMargin"];
  var inputs = Object.fromEntries(
    fields.map((f) => [f, document.getElementById(f)])
  );
  var tokenInput = document.getElementById("fipeToken");
  var form = document.getElementById("config-form");
  var resetBtn = document.getElementById("reset");
  var successMsg = document.getElementById("success");
  var errorMsg = document.getElementById("error");
  var brl3 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  var PREVIEW_FIPE = 3e4;
  var profileSelect = document.getElementById("feeProfile");
  var profileNote = document.getElementById("profileNote");
  var profile = "";
  var globalValues = { ...DEFAULTS };
  var siteFees = {};
  var isSiteField = (f) => SITE_FEE_FIELDS.includes(f);
  for (const site of SITES) {
    const option = document.createElement("option");
    option.value = site.id;
    option.textContent = site.name;
    profileSelect.append(option);
  }
  function showProfile() {
    profileNote.hidden = !profile;
    for (const f of SITE_FEE_FIELDS) {
      const own = profile ? siteFees[profile]?.[f] : void 0;
      inputs[f].value = profile ? own === void 0 ? "" : String(own) : String(globalValues[f]);
      inputs[f].placeholder = profile ? `padr\xE3o: ${globalValues[f]}` : "";
    }
    renderPreview();
  }
  profileSelect.addEventListener("change", () => {
    captureProfile();
    profile = profileSelect.value;
    showProfile();
  });
  function captureProfile() {
    if (!profile) {
      for (const f of SITE_FEE_FIELDS) globalValues[f] = readField(f);
      return;
    }
    const own = {};
    for (const f of SITE_FEE_FIELDS) if (inputs[f].value.trim() !== "") own[f] = readField(f);
    if (Object.keys(own).length) siteFees[profile] = own;
    else delete siteFees[profile];
  }
  function renderPreview() {
    const max = document.getElementById("previewMax");
    const sub = document.getElementById("previewSub");
    if (!max || !sub) return;
    const v = Object.fromEntries(fields.map((f) => [f, readField(f)]));
    const r = calculate(PREVIEW_FIPE, 0, {
      commissionRate: v.commissionRate / 100,
      adminFee: v.adminFee,
      logisticsFee: v.logisticsFee,
      towing: v.towing,
      extraCosts: v.extraCosts,
      atpvFee: DEFAULTS.atpvFee,
      ipvaFee: 0,
      resaleDiscount: v.resaleDiscount / 100,
      targetMargin: v.targetMargin / 100
    });
    max.textContent = r.maxBid > 0 ? brl3.format(r.maxBid) : "Invi\xE1vel";
    max.classList.toggle("bad", r.maxBid <= 0);
    sub.textContent = `Custos fixos ${brl3.format(r.totalCost)} \xB7 revenda ${brl3.format(r.resaleValue)}`;
  }
  function linkRange(field) {
    const range = document.getElementById(`${field}Range`);
    if (!range) return () => {
    };
    const sync = () => {
      range.value = String(Math.min(Number(range.max), readField(field)));
    };
    range.addEventListener("input", () => {
      inputs[field].value = range.value;
      renderPreview();
    });
    inputs[field].addEventListener("input", sync);
    return sync;
  }
  var rangeSyncs = ["resaleDiscount", "targetMargin"].map(linkRange);
  function selectTab(tab, focus = false) {
    document.querySelectorAll('[role="tab"]').forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute("aria-controls") ?? "");
      if (panel) panel.hidden = !on;
    });
    document.body.dataset.tab = tab.id.replace("tab-", "");
    if (focus) tab.focus();
  }
  var tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (step) {
        e.preventDefault();
        selectTab(tabs[(i + step + tabs.length) % tabs.length], true);
      }
    });
  });
  async function loadSettings() {
    const res = await storageGet("sync", [...fields, SITE_FEES_KEY]);
    const result = res.ok && res.value ? res.value : {};
    for (const f of fields) {
      const value = result[f];
      globalValues[f] = typeof value === "number" && value >= 0 ? value : DEFAULTS[f];
      inputs[f].value = String(globalValues[f]);
    }
    siteFees = cleanSiteFees(result[SITE_FEES_KEY]);
    showProfile();
    tokenInput.value = await getToken();
    rangeSyncs.forEach((sync) => sync());
    renderPreview();
  }
  var MAX = { commissionRate: 100, resaleDiscount: 95, targetMargin: 1e3 };
  function readField(f) {
    const value = parseFloat(inputs[f].value.replace(",", "."));
    if (!Number.isFinite(value) || value < 0) return profile && isSiteField(f) ? globalValues[f] : DEFAULTS[f];
    return Math.min(value, MAX[f] ?? Infinity);
  }
  var toastTimer;
  async function saveSettings() {
    const values = {};
    captureProfile();
    for (const f of fields) {
      if (profile && isSiteField(f)) {
        values[f] = globalValues[f];
        continue;
      }
      values[f] = readField(f);
      globalValues[f] = values[f];
      inputs[f].value = String(values[f]);
    }
    values[SITE_FEES_KEY] = siteFees;
    if (profile) showProfile();
    rangeSyncs.forEach((sync) => sync());
    renderPreview();
    const [res, tokenRes] = await Promise.all([setStored(values), setToken(tokenInput.value)]);
    if (res.ok && tokenRes.ok) {
      errorMsg.style.display = "none";
      void renderQuota();
      void renderSites();
      successMsg.style.display = "block";
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        successMsg.style.display = "none";
      }, 2200);
    } else {
      successMsg.style.display = "none";
      errorMsg.style.display = "block";
    }
  }
  function resetDefaults() {
    if (profile) {
      delete siteFees[profile];
      for (const f of SITE_FEE_FIELDS) inputs[f].value = "";
    } else {
      for (const f of fields) inputs[f].value = String(DEFAULTS[f]);
    }
    void saveSettings().then(() => renderSites());
  }
  form.addEventListener("input", renderPreview);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void saveSettings();
  });
  resetBtn.addEventListener("click", resetDefaults);
  void loadSettings();
  void renderSites();
  bindUpdatePrefs();
  bindBackup(() => {
    void loadSettings();
    void renderSites();
  });
  void renderQuota();
  bindFavorites();
  void renderFavorites();
  void renderUpdate();
})();
