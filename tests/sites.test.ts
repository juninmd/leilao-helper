import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { matchPatterns, selectors, siteById, siteForHost, SITES } from '../src/sites';

const manifest = JSON.parse(readFileSync(resolve(__dirname, '../manifest.json'), 'utf8'));
const matches: string[] = manifest.content_scripts.flatMap((c: { matches: string[] }) => c.matches);

describe('sites', () => {
  it('recognizes hosts with and without subdomains', () => {
    expect(siteForHost('www.copart.com.br')?.id).toBe('copart');
    expect(siteForHost('copart.com.br')?.id).toBe('copart');
    expect(siteForHost('leilao.sodresantoro.com.br')?.id).toBe('sodre');
    expect(siteForHost('www.freitasleiloeiro.com.br')?.id).toBe('freitas');
    expect(siteForHost('evilcopart.com.br')).toBeNull();
    expect(siteForHost('example.com')).toBeNull();
  });

  it('ids are unique and found by id', () => {
    expect(new Set(SITES.map(s => s.id)).size).toBe(SITES.length);
    expect(siteById('mega')?.name).toBe('Mega Leilões');
    expect(siteById('nope')).toBeNull();
  });

  it('the manifest injects the content script on every site (Freitas only on its auction pages)', () => {
    for (const site of SITES.filter(s => s.id !== 'freitas')) {
      for (const pattern of matchPatterns(site)) expect(matches, `${site.name}: ${pattern}`).toContain(pattern);
    }
    expect(matches).toContain('https://www.freitasleiloeiro.com.br/Leiloes/*');
  });

  it('detail URLs', () => {
    expect(siteById('copart')!.detail!.test('https://www.copart.com.br/lot/1234567')).toBe(true);
    expect(siteById('superbid')!.detail!.test('https://www.superbid.net/oferta/fiat-uno-2012-123')).toBe(true);
    expect(siteById('freitas')!.detail!.test('https://www.freitasleiloeiro.com.br/Leiloes/LoteDetalhes?id=1')).toBe(true);
    expect(siteById('freitas')!.detail!.test('https://www.freitasleiloeiro.com.br/Leiloes/Lotes?id=1')).toBe(false);
  });

  it('site selectors come before the generic ones, without duplicates', () => {
    const list = selectors(siteById('mega'), 'titles');
    expect(list[0]).toBe('.card-title');
    expect(list.filter(s => s === 'h1').length).toBe(1);
    expect(selectors(null, 'bids').length).toBeGreaterThan(0);
  });
});
