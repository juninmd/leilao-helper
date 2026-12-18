import { afterEach, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { mountLotNotes } from '../src/lot_notes';
import { emptyRecord, sanitize } from '../src/lot_store';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('mountLotNotes persistence', () => {
  const original = {
    window: (globalThis as any).window,
    document: (globalThis as any).document,
    chrome: (globalThis as any).chrome,
  };

  afterEach(() => {
    (globalThis as any).window = original.window;
    (globalThis as any).document = original.document;
    (globalThis as any).chrome = original.chrome;
  });

  it('serializes saves so back-to-back favorite and checklist changes both survive', async () => {
    const dom = new JSDOM('<div id="host"></div>');
    (globalThis as any).window = dom.window;
    (globalThis as any).document = dom.window.document;
    (globalThis as any).chrome = { storage: { onChanged: { addListener: () => {} } } };

    const host = dom.window.document.getElementById('host')!;
    const href = 'https://www.freitasleiloeiro.com.br/Leiloes/LoteDetalhes?leilaoId=1&loteNumero=2';
    const key = 'lot:1-2';
    const stored: Record<string, unknown> = {};
    let delayed = false;
    let releaseGet: (() => void) | null = null;
    let saves = 0;

    const store = {
      async get(k: string, url: string, title: string) {
        const snapshot = stored[k];
        if (delayed) {
          delayed = false;
          await new Promise<void>(resolve => { releaseGet = resolve; });
        }
        return sanitize(snapshot, emptyRecord(url, title));
      },
      async save(k: string, record: unknown, savedAt = Date.now()) {
        saves++;
        stored[k] = { ...(record as object), savedAt };
      },
    };

    mountLotNotes(host, store as never, href, 'Onix LT');
    await flush(); // initial load

    const panel = host.querySelector('.fipe-notes') as HTMLElement;
    const fav = panel.querySelector('.fipe-fav') as HTMLButtonElement;
    const check = panel.querySelector('.fipe-check') as HTMLInputElement;

    delayed = true;
    fav.click();
    await flush(); // first save is now awaiting storage.get
    expect(releaseGet).toBeTypeOf('function');

    check.checked = true;
    check.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    releaseGet!();
    await flush();
    await flush();
    await flush();

    expect(saves).toBeGreaterThanOrEqual(1);
    const saved = stored[key] as { fav: boolean; checks: string[] };
    expect(saved.fav).toBe(true);
    expect(saved.checks).toEqual(['edital']);
  });
});
