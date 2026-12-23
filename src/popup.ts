import { cleanSiteFees, DEFAULTS, SITE_FEE_FIELDS, SITE_FEES_KEY, SiteFeeField, SiteFees, getToken, setStored, setToken } from './settings';
import { bindBackup, bindFavorites, bindUpdatePrefs, renderFavorites, renderQuota, renderSites, renderUpdate } from './popup_extras';
import { SITES } from './sites';
import { storageGet } from './storage';
import { calculate, parseDecimalInput } from './lib';

const fields = ['commissionRate', 'adminFee', 'logisticsFee', 'towing', 'extraCosts', 'resaleDiscount', 'targetMargin'] as const;
type Field = typeof fields[number];

const inputs = Object.fromEntries(
  fields.map(f => [f, document.getElementById(f) as HTMLInputElement])
) as Record<Field, HTMLInputElement>;
const tokenInput = document.getElementById('fipeToken') as HTMLInputElement;
const form = document.getElementById('config-form') as HTMLFormElement;
const resetBtn = document.getElementById('reset') as HTMLButtonElement;
const successMsg = document.getElementById('success') as HTMLDivElement;
const errorMsg = document.getElementById('error') as HTMLDivElement;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brNumber = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
/** How a stored number shows in a field: "1.900", "5,5" (read back by parseDecimalInput). */
const fmt = (n: number) => brNumber.format(n);
const PREVIEW_FIPE = 30000;

// "Aplicar a": '' edits the global fees; a site id edits that site's overrides (empty field = use the global value).
const profileSelect = document.getElementById('feeProfile') as HTMLSelectElement;
const profileNote = document.getElementById('profileNote') as HTMLElement;
let profile = '';
let globalValues: Record<Field, number> = { ...DEFAULTS };
let siteFees: Record<string, SiteFees> = {};
const isSiteField = (f: Field): f is SiteFeeField => (SITE_FEE_FIELDS as readonly string[]).includes(f);
for (const site of SITES) {
  const option = document.createElement('option');
  option.value = site.id;
  option.textContent = site.name;
  profileSelect.append(option);
}

function showProfile() {
  profileNote.hidden = !profile;
  for (const f of SITE_FEE_FIELDS) {
    const own = profile ? siteFees[profile]?.[f] : undefined;
    inputs[f].value = profile ? (own === undefined ? '' : fmt(own)) : fmt(globalValues[f]);
    inputs[f].placeholder = profile ? `padrão: ${fmt(globalValues[f])}` : '';
  }
  renderPreview();
}
profileSelect.addEventListener('change', () => {
  // Keep what was typed for the profile being left, unsaved edits included.
  captureProfile();
  profile = profileSelect.value;
  showProfile();
});

/** Reads the four site fields into the current profile's in-memory values. */
function captureProfile() {
  if (!profile) { for (const f of SITE_FEE_FIELDS) globalValues[f] = readField(f); return; }
  const own: SiteFees = {};
  for (const f of SITE_FEE_FIELDS) if (inputs[f].value.trim() !== '') own[f] = readField(f);
  if (Object.keys(own).length) siteFees[profile] = own; else delete siteFees[profile];
}

/** "Prévia ao vivo": the max bid these settings give a R$ 30.000 FIPE car, recomputed as the buyer types. */
function renderPreview() {
  const max = document.getElementById('previewMax');
  const sub = document.getElementById('previewSub');
  if (!max || !sub) return;
  const v = Object.fromEntries(fields.map(f => [f, readField(f)])) as Record<Field, number>;
  const r = calculate(PREVIEW_FIPE, 0, {
    commissionRate: v.commissionRate / 100, adminFee: v.adminFee, logisticsFee: v.logisticsFee, towing: v.towing,
    extraCosts: v.extraCosts, atpvFee: DEFAULTS.atpvFee, ipvaFee: 0, resaleDiscount: v.resaleDiscount / 100, targetMargin: v.targetMargin / 100,
  });
  max.textContent = r.maxBid > 0 ? brl.format(r.maxBid) : 'Inviável';
  max.classList.toggle('bad', r.maxBid <= 0);
  sub.textContent = `Custos fixos ${brl.format(r.totalCost)} · revenda ${brl.format(r.resaleValue)}`;
}

/** Each % field has a slider twin; both stay in step. */
function linkRange(field: Field) {
  const range = document.getElementById(`${field}Range`) as HTMLInputElement | null;
  if (!range) return () => {};
  const sync = () => { range.value = String(Math.min(Number(range.max), readField(field))); };
  range.addEventListener('input', () => { inputs[field].value = range.value; renderPreview(); });
  inputs[field].addEventListener('input', sync);
  return sync;
}
const rangeSyncs = (['resaleDiscount', 'targetMargin'] as const).map(linkRange);

function selectTab(tab: HTMLElement, focus = false) {
  document.querySelectorAll<HTMLElement>('[role="tab"]').forEach(t => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    const panel = document.getElementById(t.getAttribute('aria-controls') ?? '');
    if (panel) panel.hidden = !on;
  });
  document.body.dataset.tab = tab.id.replace('tab-', '');
  if (focus) tab.focus();
}
const tabs = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step) { e.preventDefault(); selectTab(tabs[(i + step + tabs.length) % tabs.length], true); }
  });
});

async function loadSettings() {
  const res = await storageGet<Record<string, unknown>>('sync', [...fields, SITE_FEES_KEY]);
  const result = res.ok && res.value ? res.value : {};
  for (const f of fields) {
    const value = result[f];
    globalValues[f] = typeof value === 'number' && value >= 0 ? value : DEFAULTS[f];
    inputs[f].value = fmt(globalValues[f]);
  }
  siteFees = cleanSiteFees(result[SITE_FEES_KEY]);
  showProfile();
  tokenInput.value = await getToken();
  rangeSyncs.forEach(sync => sync());
  renderPreview();
}

const MAX: Partial<Record<Field, number>> = { commissionRate: 100, resaleDiscount: 95, targetMargin: 1000 };

/** Parses an input the Brazilian way ("1.500" = mil e quinhentos, "5,5" = cinco e meio); falls back to the default when empty/invalid. */
function readField(f: Field): number {
  const value = parseDecimalInput(inputs[f].value) ?? NaN;
  // In a site profile an empty site field means "use the global value".
  if (!Number.isFinite(value) || value < 0) return profile && isSiteField(f) ? globalValues[f] : DEFAULTS[f];
  return Math.min(value, MAX[f] ?? Infinity);
}

/** The field's problem in words, or '' when it is fine (empty is fine: it means the default). */
function fieldError(f: Field): string {
  const value = parseDecimalInput(inputs[f].value);
  if (value === null) return '';
  if (Number.isNaN(value)) return 'Digite só números, por exemplo 1.500,00 ou 5,5.';
  if (value < 0) return 'Use um valor positivo.';
  const max = MAX[f];
  if (max !== undefined && value > max) return `O máximo é ${brNumber.format(max)}.`;
  return '';
}

/** Marks invalid fields (the browser then blocks the submit and shows the message). */
function validateFields() {
  for (const f of fields) inputs[f].setCustomValidity(fieldError(f));
}
for (const f of fields) inputs[f].addEventListener('input', () => inputs[f].setCustomValidity(fieldError(f)));

let toastTimer: number | undefined;

async function saveSettings() {
  const values: Record<string, unknown> = {};
  captureProfile();
  for (const f of fields) {
    if (profile && isSiteField(f)) { values[f] = globalValues[f]; continue; }
    values[f] = readField(f);
    globalValues[f] = values[f] as number;
    inputs[f].value = fmt(values[f] as number);
  }
  values[SITE_FEES_KEY] = siteFees;
  if (profile) showProfile();
  rangeSyncs.forEach(sync => sync());
  renderPreview();

  const [res, tokenRes] = await Promise.all([setStored(values), setToken(tokenInput.value)]);
  if (res.ok && tokenRes.ok) {
    errorMsg.style.display = 'none';
    void renderQuota(); // the token decides which limit applies
    void renderSites(); // "taxas próprias" tags
    successMsg.style.display = 'block';
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { successMsg.style.display = 'none'; }, 2200);
  } else {
    successMsg.style.display = 'none';
    errorMsg.style.display = 'block';
  }
}

/** In a site profile, "Restaurar Padrões" drops that site's overrides; otherwise it resets the global fees. */
function resetDefaults() {
  if (profile) {
    delete siteFees[profile];
    for (const f of SITE_FEE_FIELDS) inputs[f].value = '';
  } else {
    for (const f of fields) inputs[f].value = fmt(DEFAULTS[f]);
  }
  void saveSettings().then(() => renderSites());
}

form.addEventListener('input', renderPreview);
// Runs before the browser's own validation, so a typed "-5" or "abc" blocks the submit like an out-of-range number would.
form.querySelector('button[type="submit"]')?.addEventListener('click', validateFields);
form.addEventListener('submit', (e) => {
  e.preventDefault();
  void saveSettings();
});

resetBtn.addEventListener('click', resetDefaults);

void loadSettings();
void renderSites();
bindUpdatePrefs();
bindBackup(() => { void loadSettings(); void renderSites(); });
void renderQuota();
bindFavorites();
void renderFavorites();
void renderUpdate();
