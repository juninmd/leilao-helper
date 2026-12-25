import { BrowserContext, expect, Locator, Page, Route, test } from '@playwright/test';
import { mkdirSync } from 'fs';
import { resolve } from 'path';
import { COPART_DETAIL_URL, COPART_LIST_URL, launch, popupUrl, ROOT, serveSite } from './fixtures';

// Screenshots used in README.md: the real extension over a made-up, unbranded auction page. The FIPE prices are made up
// too, so the images never depend on the network or show a real lot.
const OUT = resolve(ROOT, '.github/assets/screenshots');

interface Car { title: string; brand: string; model: string; price: number; bid: number; color: string; text: string }
const CARS: Car[] = [
  { title: 'Fiat Uno Way 1.4 2012/2013', brand: 'Fiat', model: 'Uno Way 1.4 Evo Flex 8V 4p', price: 33900, bid: 17500, color: '#c0392b', text: 'Pátio Franca/SP. Com chave. IPVA 2026: PAGO' },
  { title: 'Volkswagen Gol 1.0 City 2012/2013', brand: 'VW - VolksWagen', model: 'Gol City 1.0 Flex 8V 4p', price: 34200, bid: 30500, color: '#2c6e8f', text: 'Pátio Campinas/SP. Com chave' },
  { title: 'Chevrolet Onix LT 1.0 2018/2019', brand: 'GM - Chevrolet', model: 'ONIX HATCH LT 1.0 8V FlexPower 5p Mec.', price: 58700, bid: 34000, color: '#7f8c8d', text: 'Pátio Franca/SP. Sinistro, média monta' },
  { title: 'Hyundai HB20 Comfort 1.0 2015/2016', brand: 'Hyundai', model: 'HB20 Comfort 1.0 Flex 12V Mec.', price: 47300, bid: 29800, color: '#34495e', text: 'Pátio Uberaba/MG. Com chave' },
];
const brands = [...new Set(CARS.map(c => c.brand))];
const money = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

const car = (color: string) => `<svg viewBox="0 0 320 130" width="100%" style="display:block;background:#dfe5ec;border-radius:8px" aria-hidden="true">
  <rect y="104" width="320" height="26" fill="#c3ccd6"/><path d="M42 96c0-22 12-28 42-31l30-25c6-5 14-7 24-7h48c12 0 20 3 28 10l26 22c26 3 38 9 38 31v6H42z" fill="${color}"/>
  <path d="M100 65l22-19c5-4 10-5 17-5h16v24zM163 41h22c9 0 15 2 21 7l20 17h-63z" fill="#eef3f8"/>
  <circle cx="96" cy="102" r="17" fill="#222b36"/><circle cx="96" cy="102" r="8" fill="#aeb9c5"/><circle cx="232" cy="102" r="17" fill="#222b36"/><circle cx="232" cy="102" r="8" fill="#aeb9c5"/></svg>`;
const css = `body{margin:0;font-family:system-ui,sans-serif;background:#eef1f5;color:#1f2933}header{background:#fff;border-bottom:1px solid #d9e0e7;padding:14px 28px;display:flex;gap:28px;align-items:center}
header b{font-size:18px}header span{color:#52606d;font-size:14px}main{padding:20px 28px}h1{font-size:21px;margin:0 0 16px}h3{font-size:16px;margin:12px 0 6px}p{margin:4px 0;font-size:14px;color:#3e4c59}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:18px;align-items:start}.item{background:#fff;border-radius:12px;padding:14px;box-shadow:0 1px 3px #0002}.lot{max-width:660px;background:#fff;border-radius:12px;padding:20px}`;
const shell = (body: string) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Página de exemplo</title><style>${css}</style></head>
<body><header><b>Leilão de exemplo</b><span>Página fictícia para demonstração</span></header><main>${body}</main></body></html>`;
const listing = () => shell(`<h1>Veículos deste leilão</h1><div class="grid">${CARS.map((c, i) => `
  <div class="item"><a href="/lot/${1000 + i}" style="color:inherit;text-decoration:none">${car(c.color)}<h3>${c.title}</h3></a><p>Lance atual <strong>${money(c.bid)}</strong></p><p>${c.text}</p></div>`).join('')}</div>`);
const lotPage = (c: Car) => shell(`<div class="lot">${car(c.color)}<h1 style="margin-top:14px">${c.title}</h1><p>Lance atual: <strong>${money(c.bid)}</strong></p><p>${c.text}</p>
  <p>Comissão do leiloeiro: 5%. Taxa administrativa: R$ 1.250,00.</p></div>`);
const unknownLot: Car = { ...CARS[0], title: 'Fiat Marea Turbo 2.0 2001/2002', text: 'Pátio Franca/SP' };

async function mockFipe(context: BrowserContext) {
  const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
  await context.route(/api\.github\.com/, route => json(route, { tag_name: 'v0.0.1', html_url: '', draft: false, prerelease: false, body: '', assets: [] }));
  await context.route(/brasilapi\.com\.br|fipe\.parallelum\.com\.br/, route => {
    const url = route.request().url();
    if (url.endsWith('/references')) return json(route, [{ code: '340', month: 'dezembro/2026' }]);
    if (url.endsWith('/marcas/v1/carros')) return json(route, brands.map((nome, i) => ({ nome, valor: String(i + 1) })));
    if (/\/marcas\/v1\//.test(url)) return json(route, []);
    const brand = url.match(/veiculos\/v1\/carros\/(\d+)$/);
    if (brand) return json(route, CARS.flatMap((c, i) => c.brand === brands[Number(brand[1]) - 1] ? [{ modelo: c.model, valor: String(100 + i) }] : []));
    const price = url.match(/models\/(\d+)\/years\/(\d+)-1$/);
    if (price) { const c = CARS[Number(price[1]) - 100]; return json(route, { price: money(c.price), brand: c.brand, model: c.model, modelYear: Number(price[2]), fuel: 'Flex', referenceMonth: 'dezembro de 2026' }); }
    if (/\/years$/.test(url)) return json(route, [2013, 2016, 2019].map(y => ({ code: `${y}-1`, name: `${y} Flex` })));
    return json(route, []);
  });
}

let context: BrowserContext;
let lot = CARS[0];
test.beforeEach(async () => {
  mkdirSync(OUT, { recursive: true });
  lot = CARS[0];
  context = await launch();
  await mockFipe(context);
  await serveSite(context, /copart\.com\.br/, { '/lotSearchResults': listing, '/lot/1234567': () => lotPage(lot), '/lot/1002': () => lotPage(CARS[2]) });
});
test.afterEach(async () => { await context.close(); });

const settle = (page: Page) => page.waitForTimeout(1500); // entry animations (count-up, ring, chips)
const save = (target: Page | Locator, name: string) => target.screenshot({ path: `${OUT}/${name}.png` });
async function open(url: string, width: number, height: number) {
  const page = await context.newPage();
  await page.setViewportSize({ width, height });
  await page.goto(url);
  return page;
}

test('listing and radar', async () => {
  const page = await open(COPART_LIST_URL, 1500, 980);
  await expect(page.locator('.fipe-helper-container[data-state="done"]')).toHaveCount(4);
  await settle(page);
  await save(page, 'lista');
  await page.getByRole('button', { name: 'Maior lucro' }).click();
  await page.getByRole('button', { name: 'Só oportunidades' }).click();
  await settle(page);
  await page.setViewportSize({ width: 1500, height: 560 });
  await save(page, 'radar');
});

test('lot page: costs, simulator, my lot and picker; popup tabs', async () => {
  const page = await open(COPART_DETAIL_URL, 760, 1200);
  const card = page.locator('#fipe-detail-helper');
  await expect(card).toHaveAttribute('data-state', 'done');
  await card.locator('.fipe-tab[data-tab="costs"]').click();
  await settle(page);
  await save(card, 'custos');
  await card.locator('.fipe-tab[data-tab="lot"]').click();
  await card.locator('.fipe-fav').click();
  await card.locator('.fipe-checklist input').nth(0).check();
  await card.locator('.fipe-checklist input').nth(2).check();
  await card.locator('.fipe-target').fill('22.000,00');
  await card.locator('.fipe-note-field').fill('Pneus dianteiros gastos. Conferir chave reserva.');
  await page.waitForTimeout(900); // debounced save
  await save(card, 'meu-lote');
  await card.getByRole('button', { name: 'Selecionar veículo' }).click();
  await settle(page);
  await page.setViewportSize({ width: 760, height: 760 });
  await save(page, 'selecionar-veiculo');
  await page.close();

  const damaged = await open('https://www.copart.com.br/lot/1002', 760, 1000);
  await expect(damaged.locator('#fipe-detail-helper')).toHaveAttribute('data-state', 'done');
  await damaged.locator('.fipe-fav').first().waitFor({ state: 'attached' });
  await damaged.locator('.fipe-tab[data-tab="lot"]').click();
  await damaged.locator('.fipe-fav').click();
  await damaged.waitForTimeout(900);
  await damaged.locator('.fipe-tab[data-tab="lot"]').click();
  await settle(damaged);
  await save(damaged.locator('#fipe-detail-helper'), 'riscos');
  await damaged.close();

  const popup = await open(popupUrl(), 360, 640);
  await popup.addStyleTag({ content: '::-webkit-scrollbar{display:none}' }); // the popup opens in a tab here
  for (const [tab, name] of [['costs', 'custos'], ['sites', 'sites'], ['favs', 'favoritos'], ['api', 'api']]) {
    await popup.click(`#tab-${tab}`);
    await settle(popup);
    await popup.screenshot({ path: `${OUT}/popup-${name}.png` });
  }
});

test('FIPE not found', async () => {
  lot = unknownLot;
  const page = await open(COPART_DETAIL_URL, 760, 900);
  const card = page.locator('#fipe-detail-helper');
  await expect(card).toHaveAttribute('data-state', 'notfound');
  await settle(page);
  await save(card, 'fipe-nao-encontrada');
});
