/**
 * DOM Utilities for the Astral Comet extension.
 *
 * Pure helpers for text extraction from the page, with protection against
 * reading back our own UI elements (.fipe-helper-container, .fipe-modal-overlay, .fipe-radar).
 * These functions isolate DOM traversal so the main content_script stays focused
 * on rendering and state logic.
 *
 * Convention: functions that receive a `root` node assume the caller has already
 * handled any necessary guards (e.g. detail-page vs list-page context).
 */

import { extractCurrency } from './lib';

// ---------------------------------------------------------------------------
// OUI (Own UI Ignored) selector — kept in one place so every DOM helper uses it
// ---------------------------------------------------------------------------
const OWN_UI = '.fipe-helper-container, .fipe-modal-overlay, .fipe-radar';

/**
 * Extracts the raw textContent of an element, stripping extra whitespace.
 * Used as the base for other extractors so they all apply the same normalization.
 */
export function getTextContent(element: Element | null): string {
  return element?.textContent?.replace(/\s+/g, ' ').trim() || '';
}

/**
 * Returns the visible text content of `element`, but never includes text from
 * our own UI (the helper container, modal, or radar). If the element itself
 * contains our UI, we clone it, remove child UI nodes, and then extract text.
 * This prevents our computed numbers from being read back as lot data.
 */
export function pageText(element: Element): string {
  if (!element.querySelector(OWN_UI)) return getTextContent(element);
  const clone = element.cloneNode(true) as Element;
  clone.querySelectorAll(OWN_UI).forEach(node => node.remove());
  return getTextContent(clone);
}

/**
 * Walks all text nodes under `scope`, skipping any that are inside our own UI,
 * script, style, or noscript tags. Returns an array of clean text blocks.
 * Used by the red-flag risk scanner so it doesn't flag our own helper text.
 */
export function textBlocks(scope: Element): string[] {
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest(`${OWN_UI}, script, style, noscript`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  const blocks: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (text) blocks.push(text);
  }
  return blocks;
}

/**
 * Finds elements whose text matches `pattern`, while respecting the OUI guard.
 * First checks the root element itself (cloned to remove OUI children), then
 * recursively searches descendant elements that are not themselves our UI and
 * are visible (have width/height or a CSS rect).
 */
export function findElementsByText(root: ParentNode, pattern: RegExp): HTMLElement[] {
  const matches: HTMLElement[] = [];

  if (root instanceof Element) {
    const rootText = pageText(root);
    if (rootText && pattern.test(rootText)) {
      matches.push(root as HTMLElement);
    }
  }

  const elements = root.querySelectorAll('div, span, p, h1, h2, h3, h4, td, li, small, strong, a');
  for (let i = 0; i < elements.length; i += 1) {
    const element = elements[i];
    // Skip elements inside our own UI — we don't want to re-read our numbers.
    if (element.closest(OWN_UI) || !isVisible(element)) continue;
    const text = pageText(element);
    if (!text || text.length > 600) continue; // huge blocks are unlikely to be meaningful
    if (pattern.test(text)) {
      matches.push(element as HTMLElement);
    }
  }

  return matches;
}

/**
 * Checks whether an element has any visible geometry (width, height, or CSS rects).
 * Used as a guard in `findElementsByText` to skip hidden or collapsed elements.
 */
function isVisible(element: Element): boolean {
  const htmlElement = element as HTMLElement;
  return Boolean(htmlElement.offsetWidth || htmlElement.offsetHeight || htmlElement.getClientRects().length);
}

// ---------------------------------------------------------------------------
// Vehicle description detection (used by findDescriptionElement)
// ---------------------------------------------------------------------------

/**
 * Pattern for a vehicle description line, e.g. "FIAT/UNO MILLE, 08/09".
 * Format: optional prefix+slash, then brand, then model, then "MM/YY".
 */
export const VEHICLE_DESCRIPTION_PATTERN = /(?:[^/\s,]+\/)?[^/,]+\/[^,]+,\s*\d{2}\/\d{2}/i;

/**
 * Selectors that typically identify a vehicle description block on a lot card.
 * Kept in one place so `findDescriptionElement` and `countDescriptions` stay in sync.
 */
export const DESCRIPTION_SELECTORS = [
  '.cardLote-descVeic',
  '[class*="descVeic"]',
  '[class*="Descricao"]',
  '[class*="descricao"]',
  'div[style*="text-align:justify"]',
];

/**
 * Counts distinct vehicle-description elements inside `root`.
 * Returns the number of unique elements whose text matches `VEHICLE_DESCRIPTION_PATTERN`.
 */
export function countDescriptions(root: HTMLElement): number {
  const found = new Set<Element>();
  const candidates = [...(root.matches(DESCRIPTION_SELECTORS.join(',')) ? [root] : []), ...root.querySelectorAll(DESCRIPTION_SELECTORS.join(','))];
  for (const el of candidates) {
    if (VEHICLE_DESCRIPTION_PATTERN.test(getTextContent(el))) found.add(el);
  }
  return found.size;
}

/**
 * Finds the first element inside `root` whose text matches a vehicle description pattern.
 * Tries each selector in `DESCRIPTION_SELECTORS` in order; if none match, falls back to
 * `findElementsByText` with the vehicle pattern, preferring shorter texts (< 250 chars).
 */
export function findDescriptionElement(root: ParentNode): HTMLElement | null {
  for (const selector of DESCRIPTION_SELECTORS) {
    const elements = root.querySelectorAll(selector);
    for (let i = 0; i < elements.length; i += 1) {
      const text = getTextContent(elements[i]);
      if (VEHICLE_DESCRIPTION_PATTERN.test(text)) {
        return elements[i] as HTMLElement;
      }
    }
  }

  const textMatches = findElementsByText(root, VEHICLE_DESCRIPTION_PATTERN);
  return textMatches.find(element => getTextContent(element).length < 250) || null;
}

// ---------------------------------------------------------------------------
// Container management (DOM creation / ensuring structure)
// ---------------------------------------------------------------------------

/**
 * Ensures a `.fipe-helper-container` exists inside `host`, creating it if needed.
 * Also creates child `.fipe-controls` and `.fipe-results` divs if absent.
 * If `id` is provided, the container will have that id.
 */
export function ensureContainer(host: HTMLElement, insertionTarget: HTMLElement, id?: string): HTMLElement {
  let container = id
    ? host.querySelector<HTMLElement>(`#${id}`)
    : host.querySelector<HTMLElement>('.fipe-helper-container[data-role="lot"]');

  if (!container) {
    container = document.createElement('div');
    container.className = 'fipe-helper-container';
    container.dataset.role = 'lot';
    if (id) container.id = id;
    insertionTarget.appendChild(container);
  }

  // Ensure structure supports the new manual/auto UI.
  let controls = container.querySelector<HTMLElement>('.fipe-controls');
  if (!controls) {
    controls = document.createElement('div');
    controls.className = 'fipe-controls';
    container.prepend(controls);
  }

  let results = container.querySelector<HTMLElement>('.fipe-results');
  if (!results) {
    results = document.createElement('div');
    results.className = 'fipe-results';
    container.appendChild(results);
  }

  return container;
}

export function getResultsContainer(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>('.fipe-results') ?? container;
}