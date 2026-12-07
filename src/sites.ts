// Supported auction sites. Each profile says where the lots are on that site; anything a profile leaves out falls
// back to generic heuristics (headings and links that read like "Fiat Uno 1.0 2012/2013", money next to "lance").
// The manifest's content_scripts.matches must list every domain here (tests/sites.test.ts checks it).

export interface SiteProfile {
  id: string;
  name: string;
  /** Registrable domains; subdomains (www., leilao.) match too. */
  domains: string[];
  /** URL of a single-lot page. When absent, a page with no lot cards and a vehicle heading counts as one. */
  detail?: RegExp;
  /** href of a link from a listing to a lot. */
  lotLink?: RegExp;
  /** Listing cards, most specific first. */
  cards?: string[];
  /** Where the vehicle title is, inside a card or on the detail page. */
  titles?: string[];
  /** Where the current/opening bid is. */
  bids?: string[];
  /** Blocks that list the buyer's fees. */
  fees?: string[];
  /** Usual commission in percent, shown in the popup as a hint. */
  commission?: number;
}

export const SITES: readonly SiteProfile[] = [
  {
    id: 'freitas', name: 'Freitas Leiloeiro', domains: ['freitasleiloeiro.com.br'],
    detail: /LoteDetalhes/i, lotLink: /LoteDetalhes/i,
    cards: ['.cardlote', '.cardLote', '[class*="cardLote"]', '[class*="card-lote"]'],
    titles: ['.cardLote-descVeic', '[class*="descVeic"]', '[class*="Descricao"]', '[class*="descricao"]', 'div[style*="text-align:justify"]'],
    bids: ['#hdMaiorLance', '#dvMaiorLance', '[id*="MaiorLance"]', '[class*="MaiorLance"]'],
    fees: ['ul.small.text-secondary'], commission: 5,
  },
  {
    id: 'copart', name: 'Copart Brasil', domains: ['copart.com.br'],
    detail: /\/lot\/\d+/i, lotLink: /\/lot\/\d+/i,
    cards: ['[data-uname*="lotsearch"]', 'tr[class*="lot"]', '[class*="lot-card"]', '[class*="search-result"]'],
    titles: ['[data-uname="lotdetailTitle"]', 'h1.title', '[class*="lot-title"]', '[data-uname*="lotsearchLotmodel"]', 'h1'],
    bids: ['[data-uname*="lotdetailCurrentbid"]', '[data-uname*="CurrentBid"]', '[class*="bid-price"]', '[class*="current-bid"]'],
    commission: 5,
  },
  {
    id: 'superbid', name: 'Superbid', domains: ['superbid.net', 'superbid.com.br'],
    detail: /\/oferta\//i, lotLink: /\/oferta\//i,
    cards: ['[class*="offer-card"]', '[class*="OfferCard"]', '[class*="card-offer"]', '[data-testid*="offer"]'],
    titles: ['[class*="offer-title"]', '[class*="OfferTitle"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="current-bid"]', '[class*="CurrentBid"]', '[class*="offer-price"]', '[class*="price"]'],
    commission: 5,
  },
  {
    id: 'sodre', name: 'Sodré Santoro', domains: ['sodresantoro.com.br'],
    detail: /\/lote(?:s)?\/\d+|\/lote\/|[?&]lote=/i, lotLink: /\/lote/i,
    cards: ['[class*="card-lote"]', '[class*="lote-card"]', '[class*="lot-card"]', '[class*="card"]'],
    titles: ['[class*="lote-titulo"]', '[class*="lot-title"]', '[class*="titulo"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="lance-atual"]', '[class*="maior-lance"]', '[class*="lance"]'],
    commission: 5,
  },
  {
    id: 'mega', name: 'Mega Leilões', domains: ['megaleiloes.com.br'],
    detail: /-[a-z]?\d{4,}(?:[/?#]|$)/i, lotLink: /\/(?:veiculos|carros|motos|caminhoes)\/.*-[a-z]?\d{4,}/i,
    cards: ['.card', '[class*="card"]'],
    titles: ['.card-title', '[class*="card-title"]', '.section-header h1', 'h1'],
    bids: ['.card-instance-value', '[class*="instance-value"]', '[class*="value"]', '[class*="lance"]'],
    commission: 5,
  },
  {
    id: 'vip', name: 'VIP Leilões', domains: ['vipleiloes.com.br'],
    detail: /\/(?:evento\/)?(?:lote|detalhe)/i, lotLink: /\/(?:lote|detalhe)/i,
    cards: ['[class*="card-anuncio"]', '[class*="card-lote"]', '[class*="card"]'],
    titles: ['[class*="anuncio-titulo"]', '[class*="titulo"]', 'h1', 'h2', 'h3', 'h4'],
    bids: ['[class*="lance-atual"]', '[class*="valor-atual"]', '[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
  {
    id: 'zukerman', name: 'Zukerman Leilões', domains: ['zukerman.com.br'],
    detail: /\/lote\/|\/lotes\/\d+/i, lotLink: /\/lote/i,
    cards: ['[class*="card-lote"]', '[class*="lote"]', '[class*="card"]'],
    titles: ['[class*="titulo"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
  {
    id: 'palacio', name: 'Palácio dos Leilões', domains: ['palaciodosleiloes.com.br'],
    detail: /lotem?\.php|[?&]cl=\d+/i, lotLink: /lotem?\.php|[?&]cl=\d+/i,
    cards: ['[class*="lote"]', '[class*="card"]'],
    titles: ['[class*="quebraln"]', '[class*="titulo"]', 'h1', 'h2', 'h3', 'h4', 'h5'],
    bids: ['[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
  {
    id: 'parque', name: 'Parque dos Leilões', domains: ['parquedosleiloes.com.br'],
    detail: /\/lote\//i, lotLink: /\/lote\//i,
    cards: ['[class*="auction-card"]', '[class*="lote"]', '[class*="card"]'],
    titles: ['[class*="title"]', '[class*="titulo"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="bid"]', '[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
  {
    id: 'pestana', name: 'Pestana Leilões', domains: ['pestanaleiloes.com.br'],
    detail: /\/lotes?\/\d+|\/lote\//i, lotLink: /\/lote/i,
    cards: ['[class*="lote"]', '[class*="card"]'],
    titles: ['[class*="titulo"]', '[class*="title"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
  {
    id: 'leilo', name: 'Leilo', domains: ['leilo.com.br'],
    detail: /\/leilao\/[^/]+\/lote\/|\/lote\//i, lotLink: /\/lote\//i,
    cards: ['[class*="card"]', 'article'],
    titles: ['[class*="title"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="bid"]', '[class*="lance"]', '[class*="price"]'],
    commission: 5,
  },
  {
    id: 'kronberg', name: 'Kronberg Leilões', domains: ['kronbergleiloes.com.br'],
    lotLink: /\/lote|\/item/i,
    cards: ['[class*="lote"]', '[class*="card"]'],
    titles: ['[class*="titulo"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
  {
    id: 'sato', name: 'Sato Leilões', domains: ['satoleiloes.com.br'],
    lotLink: /\/lote|\/item/i,
    cards: ['[class*="lote"]', '[class*="card"]'],
    titles: ['[class*="titulo"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
  {
    id: 'judiciais', name: 'Leilões Judiciais', domains: ['leiloesjudiciais.com.br'],
    lotLink: /\/lote|\/item/i,
    cards: ['[class*="lote"]', '[class*="card"]'],
    titles: ['[class*="titulo"]', 'h1', 'h2', 'h3'],
    bids: ['[class*="lance"]', '[class*="valor"]'],
    commission: 5,
  },
];

/** Generic fallbacks used for every site after its own selectors. */
export const GENERIC = {
  cards: ['article', '[class*="card"]', '[class*="lote"]', '[class*="Lote"]', 'li'],
  titles: ['h1', 'h2', 'h3', 'h4', 'h5', '[class*="titulo"]', '[class*="title"]', '[class*="nome"]', '[class*="desc"]'],
  bids: ['[class*="lance"]', '[class*="Lance"]', '[id*="lance"]', '[id*="Lance"]', '[class*="bid"]', '[class*="valor"]', '[class*="price"]'],
};

export function siteForHost(hostname: string): SiteProfile | null {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return SITES.find(s => s.domains.some(d => host === d || host.endsWith(`.${d}`))) ?? null;
}

export function siteById(id: string): SiteProfile | null {
  return SITES.find(s => s.id === id) ?? null;
}

/** content_scripts.matches for a site: apex and any subdomain. */
export function matchPatterns(site: SiteProfile): string[] {
  return site.domains.flatMap(d => [`https://${d}/*`, `https://*.${d}/*`]);
}

/** Unique selectors, site first, then generic. */
export function selectors(site: SiteProfile | null, key: 'cards' | 'titles' | 'bids'): string[] {
  return [...new Set([...(site?.[key] ?? []), ...GENERIC[key]])];
}
