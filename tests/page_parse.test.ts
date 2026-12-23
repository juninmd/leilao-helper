import { describe, expect, it } from 'vitest';
import { mergePageFees, parsePageFees, pickBidText } from '../src/page_parse';
import { parseCurrency } from '../src/lib';

describe('parsePageFees', () => {
  it('reads the Freitas wording', () => {
    expect(parsePageFees('5% referente à comissão do leiloeiro. Despesas administrativas de Organização e Depósito no valor de R$ 1.900,00. Despesas de logística no valor de R$ 1.416,00'))
      .toEqual({ commissionRate: 0.05, adminFee: 1900, logisticsFee: 1416 });
    expect(parsePageFees('Despesas operacionais no valor de R$ 2.100,00').adminFee).toBe(2100);
  });

  it.each([
    ['Comissão do leiloeiro: 5%', 0.05],
    ['Comissão de 5% sobre o valor do lance', 0.05],
    ['O arrematante pagará 5% (cinco por cento) de comissão', 0.05],
    ['comissão do leiloeiro (7,5%)', 0.075],
    ['10% do valor da arrematação a título de comissão', 0.1],
  ])('commission: %s', (text, rate) => expect(parsePageFees(text).commissionRate).toBeCloseTo(rate));

  it('ignores percentages that are not a commission', () => {
    expect(parsePageFees('Desconto de 30% sobre a FIPE').commissionRate).toBeUndefined();
    expect(parsePageFees('Comissão de 50%').commissionRate).toBeUndefined(); // out of range: a typo or something else
  });

  it.each([
    ['Taxa administrativa: R$ 1.200,00', 1200],
    ['Taxa de administração R$ 850', 850],
    ['DSAL (Despesas sobre Administração do Leilão) R$ 990,00', 990],
  ])('admin fee: %s', (text, fee) => expect(parsePageFees(text).adminFee).toBe(fee));

  it.each([
    ['Taxa de remoção: R$ 450,00', 450],
    ['Despesas de pátio R$ 1.000,00', 1000],
  ])('logistics: %s', (text, fee) => expect(parsePageFees(text).logisticsFee).toBe(fee));

  it('IPVA paid', () => {
    expect(parsePageFees('IPVA 2026 PAGO').ipvaPaid).toBe(true);
    expect(parsePageFees('IPVA já pago').ipvaPaid).toBe(true);
    expect(parsePageFees('IPVA por conta do arrematante').ipvaPaid).toBeUndefined();
  });

  it('merge: first block that states a fee wins', () => {
    expect(mergePageFees({ adminFee: 1 }, { adminFee: 2, commissionRate: 0.05 }, { ipvaPaid: true }))
      .toEqual({ adminFee: 1, commissionRate: 0.05, ipvaPaid: true });
  });
});

describe('pickBidText', () => {
  const v = (c: string[]) => parseCurrency(pickBidText(c));
  it('prefers the current bid', () => {
    expect(v(['Lance inicial R$ 10.000,00', 'Maior lance R$ 12.000,00'])).toBe(12000);
    expect(v(['Lance inicial R$ 10.000,00 Lance atual R$ 12.500'])).toBe(12500);
    expect(v(['Último lance: R$ 8.300,00'])).toBe(8300);
  });
  it('falls back to the opening bid ("Aguardando lances")', () => {
    expect(v(['Aguardando lances', 'Lance mínimo R$ 7.000,00'])).toBe(7000);
    expect(v(['Valor inicial: R$ 15.000'])).toBe(15000);
  });
  it('skips fees and increments', () => {
    expect(v(['Incremento R$ 200,00', 'Taxa administrativa R$ 1.200,00', 'R$ 9.900,00'])).toBe(9900);
    expect(v(['Maior lance R$ 12.000,00 Incremento R$ 500,00'])).toBe(12000);
  });
  it('no money: 0', () => expect(pickBidText(['Sem lances'])).toBe('0'));
});

describe('parseCurrency with round bids', () => {
  it.each([['R$ 12.500', 12500], ['R$ 800', 800], ['R$ 1.234.567,89', 1234567.89]])('%s', (t, n) => expect(parseCurrency(t)).toBe(n));
});

describe('pickBidText on the live Freitas layout', () => {
  it('lot with no bids: the opening bid, not the increment', () => {
    const card = 'Detalhes FIAT/UNO R$ 5.000,00 Lance Inicial R$ 500,00 Incremento Mínimo Maior lance: Aguardando lances';
    expect(parseCurrency(pickBidText([card, 'R$ 5.000,00 Lance Inicial', 'R$ 500,00 Incremento Mínimo', 'R$ 5.000,00', 'R$ 500,00']))).toBe(5000);
  });
});

describe('QA sweep (Dec 2026)', () => {
  it('reads "IPVA 2025: PAGO" and "IPVA: pago", not "IPVA a pagar" or "não pago"', () => {
    expect(parsePageFees('IPVA 2025: PAGO').ipvaPaid).toBe(true);
    expect(parsePageFees('IPVA: pago').ipvaPaid).toBe(true);
    expect(parsePageFees('IPVA a pagar').ipvaPaid).toBeUndefined();
    expect(parsePageFees('IPVA 2025: não pago').ipvaPaid).toBeUndefined();
  });

  it('a daily yard fee is not the logistics cost', () => {
    for (const t of ['Taxa de pátio R$ 60,00 por dia', 'Taxa de pátio R$ 60,00/dia', 'taxa de guarda R$ 45,00 (diária)', 'Taxa de pátio: R$ 60 por dia', 'Taxa de pátio R$ 60,00 à diária', 'Taxa de guarda R$ 45,00 por diária', 'Despesas de logística no valor de R$ 80,00 por dia'])
      expect(parsePageFees(t).logisticsFee, t).toBeUndefined();
    expect(parsePageFees('Taxa de pátio R$ 600,00').logisticsFee).toBe(600);
    expect(parsePageFees('Taxa de remoção R$ 1.200,00; diárias por conta do arrematante').logisticsFee).toBe(1200);
  });

  it('never reads the appraisal value as the bid', () => {
    expect(pickBidText(['Valor de avaliação: R$ 40.000,00 · Lance inicial: R$ 6.000,00'])).toBe('R$ 6.000,00');
    expect(pickBidText(['Avaliado em R$ 40.000,00', 'Lance R$ 6.000,00'])).toBe('R$ 6.000,00');
    expect(pickBidText(['Avaliação: R$ 40.000,00'])).toBe('0');
  });

  it('a current bid of R$ 0,00 falls back to the opening bid', () => {
    expect(pickBidText(['Lance atual: R$ 0,00', 'Lance inicial: R$ 6.000,00'])).toBe('R$ 6.000,00');
    expect(pickBidText(['Maior lance R$ 0,00 Lance inicial R$ 8.000,00'])).toBe('R$ 8.000,00');
    expect(pickBidText(['Lance atual: R$ 7.500,00', 'Lance inicial: R$ 6.000,00'])).toBe('R$ 7.500,00');
  });
});
