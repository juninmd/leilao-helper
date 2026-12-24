import { PageFees } from './lib';

// Text that leaves the page by the buyer's own click: the "Copiar resumo" text and the "A leitura saiu errada?" issue.
// Pure functions so the exact wording is covered by unit tests.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const money = (v: number) => brl.format(Math.round(v)).replace(/ /g, ' ');

export interface SummaryInput {
  title: string;
  url: string;
  fipe: number | null;
  fipeModel?: string;
  /** null when the page shows no bid: the summary then leaves cost and profit out. */
  bid: number | null;
  totalCost: number;
  profit: number;
  maxBid: number;
  score?: number;
  verdict?: string;
  risks: string[];
}

/** A few lines in Portuguese, ready to paste in a chat with a partner or mechanic. */
export function lotSummary(i: SummaryInput): string {
  const lines = [i.title.trim().slice(0, 160) || 'Lote de leilão'];
  if (i.fipe) {
    lines.push(`FIPE ${money(i.fipe)}${i.fipeModel ? ` (${i.fipeModel.slice(0, 80)})` : ''} · ${i.bid === null ? 'lance não encontrado' : `lance ${money(i.bid)}`}`);
    if (i.bid !== null) {
      const sign = i.profit >= 0 ? `lucro ▲ ${money(i.profit)}` : `prejuízo ▼ ${money(-i.profit)}`;
      lines.push(`Custo total ${money(i.totalCost)} → ${sign}${i.score !== undefined ? ` (nota ${i.score}${i.verdict ? `, ${i.verdict}` : ''})` : ''}`);
    }
    lines.push(i.maxBid > 0 ? `Lance máximo ${money(i.maxBid)}` : 'Lance máximo: inviável (custos fixos acima da FIPE)');
  } else {
    lines.push(i.bid === null
      ? `Lance não encontrado · custos sem o lance ${money(i.totalCost)} (FIPE não encontrada)`
      : `Lance ${money(i.bid)} · custo total ${money(i.totalCost)} (FIPE não encontrada)`);
  }
  if (i.risks.length) lines.push(`Atenção: ${i.risks.slice(0, 6).join(', ').toLowerCase()}`);
  if (/^https:\/\//.test(i.url)) lines.push(i.url);
  lines.push('Estimativa do Leilão FIPE Helper. Confira o edital.');
  return lines.join('\n');
}

export const ISSUES_NEW = 'https://github.com/juninmd/leilao-helper/issues/new';
const BODY_MAX = 3500;

export interface ReportInput {
  host: string;
  url: string;
  version: string;
  browser: string;
  description: string;
  /** "Marca Modelo Ano" as the extension read it, or null when it could not read a vehicle. */
  vehicle: string | null;
  bidText: string;
  bidValue: number;
  pageFees: PageFees;
  fipeModel?: string;
  /** Card state: done, notfound, error… */
  state: string;
}

/** Link to a new GitHub issue with what the card read from this lot, for the buyer to review and send. */
export function reportIssueUrl(i: ReportInput): string {
  const fees = [
    i.pageFees.commissionRate !== undefined ? `comissão ${(i.pageFees.commissionRate * 100).toLocaleString('pt-BR')}%` : '',
    i.pageFees.adminFee !== undefined ? `adm. ${money(i.pageFees.adminFee)}` : '',
    i.pageFees.logisticsFee !== undefined ? `logística ${money(i.pageFees.logisticsFee)}` : '',
    i.pageFees.ipvaPaid ? 'IPVA pago' : '',
  ].filter(Boolean).join('; ') || 'nenhuma (usou as taxas do popup)';
  const clip = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);
  const body = [
    `Site: ${clip(i.host, 80)}`,
    `Lote: ${/^https:\/\//.test(i.url) ? clip(i.url, 400) : '(sem link)'}`,
    `Versão: ${clip(i.version, 20)} (${clip(i.browser, 20)})`,
    `Título lido: ${clip(i.description, 200) || '(nenhum)'}`,
    `Veículo entendido: ${i.vehicle ? clip(i.vehicle, 120) : '(não entendido)'}`,
    `FIPE usada: ${i.fipeModel ? clip(i.fipeModel, 120) : '(nenhuma)'}`,
    `Lance lido: ${i.bidValue > 0 ? money(i.bidValue) : '(nenhum)'} (texto: "${clip(i.bidText, 80)}")`,
    `Taxas lidas da página: ${fees}`,
    `Estado do card: ${clip(i.state, 20)}`,
    '',
    'O que estava errado e qual era o valor certo:',
    '',
  ].join('\n').slice(0, BODY_MAX);
  const title = `[${clip(i.host.replace(/^www\./, ''), 60)}] leitura errada no lote`;
  return `${ISSUES_NEW}?${new URLSearchParams({ title, body }).toString()}`;
}
