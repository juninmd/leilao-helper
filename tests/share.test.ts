import { describe, expect, it } from 'vitest';
import { ISSUES_NEW, lotSummary, reportIssueUrl } from '../src/share';

describe('lotSummary', () => {
  const base = { title: 'Fiat Uno Mille 1.0 2012/2013', url: 'https://www.copart.com.br/lot/904', fipe: 22400, fipeModel: 'Uno Mille 1.0', bid: 9800, totalCost: 17060, profit: 5340, maxBid: 13900, score: 71, verdict: 'Bom negócio', risks: ['Pequena monta'] };

  it('writes the numbers a partner needs, with the link', () => {
    const text = lotSummary(base);
    expect(text).toContain('Fiat Uno Mille 1.0 2012/2013');
    expect(text).toContain('FIPE R$ 22.400 (Uno Mille 1.0) · lance R$ 9.800');
    expect(text).toContain('Custo total R$ 17.060 → lucro ▲ R$ 5.340 (nota 71, Bom negócio)');
    expect(text).toContain('Lance máximo R$ 13.900');
    expect(text).toContain('Atenção: pequena monta');
    expect(text).toContain('https://www.copart.com.br/lot/904');
  });

  it('says loss, unviable and missing FIPE plainly', () => {
    expect(lotSummary({ ...base, profit: -1200, maxBid: 0 })).toContain('prejuízo ▼ R$ 1.200');
    expect(lotSummary({ ...base, maxBid: 0 })).toContain('inviável');
    const none = lotSummary({ ...base, fipe: null, risks: [] });
    expect(none).toContain('FIPE não encontrada');
    expect(none).not.toContain('Atenção');
  });

  it('without a bid says so and leaves cost, profit and score out', () => {
    const text = lotSummary({ ...base, bid: null });
    expect(text).toContain('FIPE R$ 22.400 (Uno Mille 1.0) · lance não encontrado');
    expect(text).toContain('Lance máximo R$ 13.900');
    expect(text).not.toMatch(/lucro|nota|Custo total/);
    expect(lotSummary({ ...base, bid: null, fipe: null })).toContain('Lance não encontrado · custos sem o lance R$ 17.060');
  });

  it('leaves out links that are not https', () => {
    expect(lotSummary({ ...base, url: 'javascript:alert(1)' })).not.toContain('javascript');
  });
});

describe('reportIssueUrl', () => {
  const input = {
    host: 'www.copart.com.br', url: 'https://www.copart.com.br/lot/5521', version: '1.2.0', browser: 'Chrome',
    description: 'VW - Gol 1.0 12/13', vehicle: 'VW Gol 2013', bidText: 'Lance inicial R$ 12', bidValue: 12,
    pageFees: { commissionRate: 0.05, adminFee: 650 }, fipeModel: 'Gol 1.0', state: 'done',
  };

  it('opens a new issue on this repo with what the card read', () => {
    const url = new URL(reportIssueUrl(input));
    expect(`${url.origin}${url.pathname}`).toBe(ISSUES_NEW);
    expect(url.searchParams.get('title')).toBe('[copart.com.br] leitura errada no lote');
    const body = url.searchParams.get('body')!;
    expect(body).toContain('Lote: https://www.copart.com.br/lot/5521');
    expect(body).toContain('Título lido: VW - Gol 1.0 12/13');
    expect(body).toContain('Lance lido: R$ 12 (texto: "Lance inicial R$ 12")');
    expect(body).toContain('comissão 5%; adm. R$ 650');
    expect(body).toContain('Versão: 1.2.0 (Chrome)');
  });

  it('caps the body and handles a lot it could not read', () => {
    const url = new URL(reportIssueUrl({ ...input, description: 'x'.repeat(10000), vehicle: null, pageFees: {}, url: '' }));
    const body = url.searchParams.get('body')!;
    expect(body.length).toBeLessThanOrEqual(3500);
    expect(body).toContain('Veículo entendido: (não entendido)');
    expect(body).toContain('nenhuma (usou as taxas do popup)');
    expect(body).toContain('Lote: (sem link)');
  });
});
