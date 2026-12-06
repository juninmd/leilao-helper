import { describe, expect, it } from 'vitest';
import { findModelYear, looksLikeVehicle, parseVehicle } from '../src/vehicle_text';

const now = new Date('2026-12-06');

describe('parseVehicle: titles as the supported sites print them', () => {
  it.each([
    // Detran format (Freitas, Palácio, Detran auctions) keeps the original parser
    ['FIAT/UNO MILLE, 08/09', { brand: 'FIAT', model: 'UNO MILLE', modelYear: 2009 }],
    ['I/VW/GOL 1.0 CITY, 12/13', { brand: 'VW', model: 'GOL 1.0 CITY', modelYear: 2013 }],
    // Free text (Copart, Superbid, Sodré, Mega, VIP, Zukerman…)
    ['Fiat Uno Mille Way 1.0 Flex 2012/2013', { brand: 'FIAT', model: 'UNO MILLE WAY 1.0 FLEX', modelYear: 2013 }],
    ['VOLKSWAGEN GOL 1.0 12/13', { brand: 'VW', model: 'GOL 1.0', modelYear: 2013 }],
    ['VW - Gol 1.6 Power 2008/2009', { brand: 'VW', model: 'GOL 1.6 POWER', modelYear: 2009 }],
    ['CHEVROLET ONIX 1.0 LT - ANO 2019', { brand: 'CHEVROLET', model: 'ONIX 1.0 LT', modelYear: 2019 }],
    ['Honda CG 160 Titan 2021/2022', { brand: 'HONDA', model: 'CG 160 TITAN', modelYear: 2022 }],
    ['HYUNDAI HB20 1.0M COMFORT 2019', { brand: 'HYUNDAI', model: 'HB20 1.0M COMFORT', modelYear: 2019 }],
    ['Mercedes-Benz C 180 2015/2016', { brand: 'MERCEDES-BENZ', model: 'C 180', modelYear: 2016 }],
    ['M.BENZ ACCELO 815 2011/2012', { brand: 'M.BENZ', model: 'ACCELO 815', modelYear: 2012 }],
    ['Land Rover Range Rover Evoque 2.0 2013/2014', { brand: 'LAND ROVER', model: 'RANGE ROVER EVOQUE 2.0', modelYear: 2014 }],
    ['Automóvel Toyota Corolla XEi 2.0 2018/2019', { brand: 'TOYOTA', model: 'COROLLA XEI 2.0', modelYear: 2019 }],
    ['Lote 12 - Moto Yamaha Fazer 250 2015', { brand: 'YAMAHA', model: 'FAZER 250', modelYear: 2015 }],
    ['RENAULT SANDERO 1.0 EXP 16V, Ano/Modelo: 2014/2015, Cor Prata', { brand: 'RENAULT', model: 'SANDERO 1.0 EXP 16V', modelYear: 2015 }],
    ['Jeep Renegade Longitude 1.8 2017/17', { brand: 'JEEP', model: 'RENEGADE LONGITUDE 1.8', modelYear: 2017 }],
  ])('%s', (title, expected) => expect(parseVehicle(title, '', now)).toEqual(expected));

  it('takes the year from extra lot text when the title has none', () => {
    expect(parseVehicle('Ford Ka SE 1.0', 'Placa final 3 · Ano/Modelo: 2017/2018 · Flex', now)).toEqual({ brand: 'FORD', model: 'KA SE 1.0', modelYear: 2018 });
  });

  it.each([
    'Apartamento 2 dormitórios - 2019',
    'Lote de sucatas diversas',
    'Leilão 12/05/2026 às 10h',
    'Ford Ka sem ano',
    'Notebook Dell 2020',
    '',
  ])('rejects %s', title => expect(parseVehicle(title, '', now)).toBeNull());

  it('ignores a brand far into a sentence', () => {
    expect(parseVehicle('Peças diversas e acessórios usados compatíveis com Honda 2010', '', now)).toBeNull();
  });
});

describe('findModelYear', () => {
  it('does not read dates or prices as years', () => {
    expect(findModelYear('Encerra 12/05/2026', now)).toBeNull();
    expect(findModelYear('Lance R$ 2.015,00', now)).toBeNull();
  });
  it('rejects pairs that are too far apart and future years', () => {
    expect(findModelYear('2010/2015', now)?.modelYear).not.toBe(2015);
    expect(findModelYear('2030', now)).toBeNull();
  });
  it('accepts next year models', () => {
    expect(findModelYear('2026/2027', now)?.modelYear).toBe(2027);
  });
});

describe('looksLikeVehicle', () => {
  it('needs a short title', () => {
    expect(looksLikeVehicle('Fiat Uno 2010')).toBe(true);
    expect(looksLikeVehicle(`Fiat Uno 2010 ${'x'.repeat(260)}`)).toBe(false);
  });
});
