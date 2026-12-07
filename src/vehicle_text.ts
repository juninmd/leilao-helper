import { expandYear, parseDescription } from './lib';

export interface ParsedVehicle { brand: string; model: string; modelYear: number }

// Brands as auction sites write them in free-text titles ("Fiat Uno Mille 1.0 2012/2013", "VW - GOL 1.0 12/13").
// Longest first so "LAND ROVER" wins over "LAND". Keys are accent-free uppercase with single spaces; the value is
// what is passed on to the FIPE brand matcher (which also knows VW, GM, M.BENZ and friends).
const BRANDS: [string, string][] = ([
  ['MERCEDES BENZ', 'MERCEDES-BENZ'], ['MERCEDES', 'MERCEDES-BENZ'], ['M BENZ', 'M.BENZ'], ['MBENZ', 'M.BENZ'],
  ['LAND ROVER', 'LAND ROVER'], ['ALFA ROMEO', 'ALFA ROMEO'], ['ASTON MARTIN', 'ASTON MARTIN'], ['ROLLS ROYCE', 'ROLLS ROYCE'],
  ['GREAT WALL', 'GWM'], ['HARLEY DAVIDSON', 'HARLEY-DAVIDSON'], ['CAOA CHERY', 'CAOA CHERY'], ['ROYAL ENFIELD', 'ROYAL ENFIELD'],
  ['VOLKSWAGEN', 'VW'], ['VOLKS', 'VW'], ['VW', 'VW'], ['CHEVROLET', 'CHEVROLET'], ['CHEV', 'CHEVROLET'], ['GM', 'CHEVROLET'],
  ['FIAT', 'FIAT'], ['FORD', 'FORD'], ['RENAULT', 'RENAULT'], ['TOYOTA', 'TOYOTA'], ['HONDA', 'HONDA'], ['HYUNDAI', 'HYUNDAI'],
  ['NISSAN', 'NISSAN'], ['JEEP', 'JEEP'], ['PEUGEOT', 'PEUGEOT'], ['CITROEN', 'CITROEN'], ['MITSUBISHI', 'MITSUBISHI'],
  ['KIA MOTORS', 'KIA'], ['KIA', 'KIA'], ['BMW', 'BMW'], ['AUDI', 'AUDI'], ['VOLVO', 'VOLVO'], ['SUZUKI', 'SUZUKI'],
  ['YAMAHA', 'YAMAHA'], ['KAWASAKI', 'KAWASAKI'], ['DAFRA', 'DAFRA'], ['SHINERAY', 'SHINERAY'], ['TRIUMPH', 'TRIUMPH'],
  ['DUCATI', 'DUCATI'], ['KTM', 'KTM'], ['HAOJUE', 'HAOJUE'], ['BAJAJ', 'BAJAJ'], ['CHERY', 'CHERY'], ['JAC', 'JAC'],
  ['BYD', 'BYD'], ['GWM', 'GWM'], ['RAM', 'RAM'], ['DODGE', 'DODGE'], ['CHRYSLER', 'CHRYSLER'], ['PORSCHE', 'PORSCHE'],
  ['MINI', 'MINI'], ['JAGUAR', 'JAGUAR'], ['LEXUS', 'LEXUS'], ['SUBARU', 'SUBARU'], ['SSANGYONG', 'SSANGYONG'],
  ['SCANIA', 'SCANIA'], ['IVECO', 'IVECO'], ['AGRALE', 'AGRALE'], ['TROLLER', 'TROLLER'], ['SMART', 'SMART'],
  ['LIFAN', 'LIFAN'], ['EFFA', 'EFFA'], ['JETOUR', 'JETOUR'], ['OMODA', 'OMODA'], ['ZEEKR', 'ZEEKR'], ['GAC', 'GAC'],
  ['TESLA', 'TESLA'], ['INFINITI', 'INFINITI'], ['MASERATI', 'MASERATI'], ['FERRARI', 'FERRARI'], ['LAMBORGHINI', 'LAMBORGHINI'],
  ['MOTTU', 'MOTTU'], ['SHERCO', 'SHERCO'], ['BULL', 'BULL'], ['FOTON', 'FOTON'], ['SINOTRUK', 'SINOTRUK'], ['DAF', 'DAF'],
  ['MAN', 'MAN'], ['VOLARE', 'VOLARE'], ['MARCOPOLO', 'MARCOPOLO'],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length);

// Words that may come before the brand in a title ("Automóvel Fiat Uno", "Lote 12 - Moto Honda CG", "I/Toyota").
const NOISE = new Set(['LOTE', 'LT', 'N', 'NO', 'VEICULO', 'AUTOMOVEL', 'CARRO', 'MOTO', 'MOTOCICLETA', 'CAMINHAO', 'CAMINHONETE',
  'CAMIONETA', 'UTILITARIO', 'ONIBUS', 'MICRO', 'MICROONIBUS', 'VAN', 'SUV', 'PICKUP', 'PICK', 'UP', 'IMPORTADO', 'IMP', 'I', 'MARCA', 'SUCATA']);
const BRAND_KEYS = BRANDS.map(([key, value]) => ({ tokens: key.split(' '), value }));

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[‐-―]/g, '-');

interface YearHit { modelYear: number; index: number; end: number }

/** Model year in a free-text title: "2012/2013", "12/13", "Ano/Modelo: 2013", "2013/14" or a lone "2013". */
export function findModelYear(text: string, now = new Date()): YearHit | null {
  const t = fold(text);
  const max = now.getFullYear() + 1;
  const ok = (y: number) => y >= 1950 && y <= max;
  const hits: [RegExp, (m: RegExpExecArray) => number | null][] = [
    // "2012/2013", "2012-2013", "2012 / 13"
    [/(?<![\d/]|\d[.,])((?:19|20)\d{2})\s*[/-]\s*((?:19|20)?\d{2})(?![\d/]|[.,]\d)/, m => { const y = m[2].length === 2 ? Math.floor(Number(m[1]) / 100) * 100 + Number(m[2]) : Number(m[2]); return y >= Number(m[1]) && y - Number(m[1]) <= 1 ? y : null; }],
    // "ANO: 2013", "ANO/MODELO 2013", "MOD. 2013", "FAB/MOD: 12/13" is handled below
    [/\b(?:ANO(?:\s*(?:\/|DE)?\s*(?:MODELO|MOD\.?|FAB(?:RICACAO)?\.?))?|MOD(?:ELO)?\.?)\s*[:.]?\s*((?:19|20)\d{2})(?![\d/])/, m => Number(m[1])],
    // Detran-style "12/13", not a date ("12/05/2026") nor a price.
    [/(?<![\d/]|\d[.,])(\d{2})\s*\/\s*(\d{2})(?![\d/]|[.,]\d)/, m => { const a = Number(m[1]); const b = Number(m[2]); return b === a || b === (a + 1) % 100 ? expandYear(b, now) : null; }],
    // a lone year at the end or followed by a separator
    [/(?<![\d/]|\d[.,])((?:19[5-9]|20[0-4])\d)(?![\d/]|[.,]\d)/, m => Number(m[1])],
  ];
  for (const [re, read] of hits) {
    const g = new RegExp(re.source, 'g');
    for (let m = g.exec(t); m; m = g.exec(t)) {
      const y = read(m);
      if (y !== null && ok(y)) return { modelYear: y, index: m.index, end: m.index + m[0].length };
    }
  }
  return null;
}

function findBrand(t: string): { brand: string; end: number } | null {
  const tokens = [...t.matchAll(/[A-Z0-9]+/g)].map(m => ({ text: m[0], end: m.index! + m[0].length }));
  // Only near the start: a brand deep inside a sentence ("... como Honda ...") is not the title's brand.
  for (let i = 0; i < Math.min(tokens.length, 5); i++) {
    for (const { tokens: key, value } of BRAND_KEYS) {
      if (key.every((k, j) => tokens[i + j]?.text === k)) return { brand: value, end: tokens[i + key.length - 1].end };
    }
    if (!NOISE.has(tokens[i].text) && !/^\d+$/.test(tokens[i].text)) return null;
  }
  return null;
}

const MODEL_TAIL_NOISE = /\s*(?:\b(?:ANO|MODELO|MOD|FAB|FABRICACAO|COR|PLACA|FINAL|KM|COMBUSTIVEL|CHASSI|RENAVAM)\b.*|[-–,;:|/(]+\s*)$/;

/**
 * Brand, model and model year from a lot title as any of the supported sites print it.
 * First tries the Detran format ("FIAT/UNO MILLE, 08/09"); then free text ("Fiat Uno Mille Way 1.0 Flex 2012/2013",
 * "VW - Gol 1.0 12/13", "CHEVROLET ONIX LT 1.0 - ANO 2019"). `extra` is extra lot text where the year may be
 * (detail pages often show "Ano/Modelo: 2013" in a separate field).
 */
export function parseVehicle(title: string, extra = '', now = new Date()): ParsedVehicle | null {
  const detran = parseDescription(title);
  if (detran) return detran;
  if (!title || title.length > 250) return null;

  const t = fold(title).replace(/\s+/g, ' ').trim();
  const brand = findBrand(t);
  if (!brand) return null;
  const year = findModelYear(t, now) ?? (extra ? findModelYear(extra, now) : null);
  if (!year) return null;

  const yearInTitle = findModelYear(t, now);
  let model = yearInTitle && yearInTitle.index >= brand.end ? t.slice(brand.end, yearInTitle.index) : t.slice(brand.end);
  for (let prev = ''; prev !== model;) { prev = model; model = model.replace(MODEL_TAIL_NOISE, ''); }
  model = model.replace(/^[\s\-/:,.]+/, '').replace(/\s+/g, ' ').trim();
  if (!model || !/[A-Z0-9]/.test(model)) return null;
  return { brand: brand.brand, model, modelYear: year.modelYear };
}

/** True when the text reads like one vehicle title (short, with a brand and a year). */
export function looksLikeVehicle(text: string): boolean {
  return text.length > 0 && text.length < 250 && parseVehicle(text) !== null;
}
