# AGENTS.md

Astral Comet: Chrome and Firefox (MV3) extension that shows FIPE price and estimated profit on lots of the main Brazilian vehicle auction sites (Freitas, Copart, Superbid, Sodré Santoro, Mega, VIP and others; see `src/sites.ts`).

## Stack

- TypeScript (strict), bundled with tsup (IIFE), pnpm
- Tests: vitest (unit), Playwright (e2e with the extension loaded in Chromium)
- Firefox dev: web-ext
- APIs: BrasilAPI (brands and models), FIPE API v2 `fipe.parallelum.com.br` (years and price)

## Commands

Before a PR, in this order (what `ci.yml` runs, Node 22):

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test             # vitest, a few seconds
pnpm test:e2e         # build + Playwright, about 2 min
pnpm lint:ext         # 0 errors expected; the innerHTML warnings are known
git checkout docs/screenshots   # e2e rewrites these images; commit them only when the UI changed
```

Others: `pnpm watch`, `pnpm dev` (Firefox), `pnpm screenshots` (README images), `pnpm release next` (simulates the next version, writes to `release/`). One e2e test: `pnpm build && npx playwright test -g "part of the title"` (without the build it tests the old `dist/`).

E2E needs a full Chrome or Chromium: `chrome-headless-shell` does not load extensions. Point to it with `CHROME_PATH=/path/to/chrome`; the default is `/opt/pw-browsers`. `LIVE=1 pnpm test` and `LIVE=1 pnpm test:e2e` hit the real FIPE APIs and spend quota: only when asked.

## Structure

- `src/content_script.ts` - injects the card into lot pages; MutationObserver, manual mode, errors
- `src/vehicle_picker.ts`, `src/combobox.ts`, `src/search.ts` - "select vehicle" modal, keyboard combobox, accent-insensitive multi-term search
- `src/fipe_service.ts`, `src/fipe_http.ts`, `src/persistent_cache.ts` - FIPE lookup, fetch with timeout, persistent cache, 429 pause
- `src/model_match.ts`, `src/depara.ts` - model ranking and name mapping tables (every entry comes from a real lot)
- `src/sites.ts` - one profile per supported site (domains, lot URL, card/title/bid/fee selectors); generic fallbacks
- `src/vehicle_text.ts` - free-text lot title → brand/model/model year (Detran format first, via `parseDescription`)
- `src/page_parse.ts` - fees (commission, admin, logistics, IPVA paid) and the bid from lot text, any site
- `src/lib.ts` - pure functions (parseCurrency, parseDescription, calculate, dealScore, bidRange)
- `src/risks.ts`, `src/radar.ts` - risk chips and the auction-list radar
- `src/lot_store.ts`, `src/lot_notes.ts` - per-lot favorite, checklist, target bid, notes and the last computed numbers (`snap`, saved once the lot is followed); `lot_notes.ts` is the "Meu lote" tab UI
- `src/share.ts` - "Copiar resumo" text and the prefilled "A leitura saiu errada?" GitHub issue link (pure)
- `src/bid_alerts.ts` - bid alert rule: content script reports followed lots' bids, background notifies on the crossing (`notifications` permission, `bidAlerts` pref)
- `src/settings.ts`, `src/popup.{html,ts}`, `src/popup_extras.ts` - defaults, chrome.storage.sync, global and per-site fees (`siteFees`), disabled sites (`disabledSites`), JSON backup, FIPE token
- `src/update_check.ts`, `src/background.ts` - GitHub release check (12 h cache, back-off after a failed call as long as GitHub asks via Retry-After/X-RateLimit-Reset, else 1 h, notes, assets, skip a version, auto-check pref), "install now" via `runtime.requestUpdateCheck`, reload on `onUpdateAvailable`
- `src/icons/` - `icon.svg` (48, 128) and `icon-small.svg` (16, 32, no detail) are the sources; the PNGs are rendered from them at the exact size and copied to `dist/icons/`
- `scripts/release*.mts` - version from Conventional Commits, notes, Chrome/Firefox packages, `updates.json`
- `tests/` (vitest), `e2e/` (Playwright fixtures and specs), `docs/screenshots/` (written by e2e), `e2e/readme.shots.ts` + `e2e/shots.config.ts` (write the README images to `.github/assets/screenshots/`)

## Conventions

- A new site needs a profile in `src/sites.ts`, its domains in `manifest.json` `content_scripts` (tests/sites.test.ts checks it) and an e2e fixture if its layout is special. Freitas keeps its own card/fee path in `content_script.ts` (`IS_FREITAS`); other sites go through the generic title-first detection.
- Keep the manifest compatible with Chrome and Firefox; the gecko id `astral-comet@juninmd.github.io` never changes (changing it breaks updates for installed users).
- Injected UI uses its own CSS with the `.fipe-*` prefix. Mutations of the extension's DOM (`.fipe-helper-container`, `.fipe-modal-overlay`, `.fipe-radar`) must stay ignored by the observer, or it loops.
- Pure logic goes in `lib.ts` with a unit test; DOM behavior is covered by e2e.
- When a new auction lot name does not match, add an entry in `depara.ts` and a case in `tests/model_match.test.ts` (real lot name, real FIPE name). Do not loosen the matcher.
- Listing cards are evaluated only when near the viewport (`whenNear` in `content_script.ts`) and FIPE lookups run at most 3 at a time (`limited`). E2E listings that need every card evaluated must scroll.
- `storage.local` keys: `fipe-cache:*` (disposable FIPE answers, usage and cooldown), `lot:*` (the buyer's notes and picked vehicle, never drop them; the key carries the site id except on Freitas, see `lotKey`), `fipeToken`, `astralComet*` (bid alerts, update check). Settings live in `storage.sync`.
- The FIPE token lives in `storage.local` (`getToken`/`setToken`); older synced copies are moved there on first read.
- `commissionRate` is stored in **percent** in storage (popup) and converted to a fraction in `settings.ts`. The commission read from the page is already a fraction.
- BrasilAPI returns `{ modelo, valor }` for models and `{ nome, valor }` for brands; FIPE v2 returns `{ code, name }` and `price`. Do not assume other field names.
- E2E uses fixtures from `e2e/fixtures.ts` (`listPage`/`detailPage` for Freitas, `siteListPage`/`siteDetailPage` for the others). Auction sites block automation: never scrape them for real.
- README images use a made-up auction page: no real auctioneer's name, logo or layout, no real lot.
- UI text is in Portuguese (pt-BR). Code, identifiers and commits are in English.
- Commits and squash PR titles use Conventional Commits: they set the published version. `feat` gives minor, `fix`/`perf`/`revert` give patch, `!`/BREAKING gives major. `chore`, `docs`, `ci` and `test` do not release.
- The version comes from the git tag. Do not commit a version bump in `manifest.json`.

## CI and release

- `validate.yml` (reusable, `juninmd/base-actions`): lint only warns; a `high` dependency audit blocks. `security.yml`: Gitleaks.
- `release.yml`: every push to `master` computes the version and, when there is one, publishes tag `vX.Y.Z` with the Chrome zip, the signed `.xpi` and `updates.json`. Installed Firefox copies update by themselves, so a merged `feat` or `fix` reaches users. Optional Chrome Web Store upload.

<!-- base-actions-main-policy -->
## GitHub Actions — padrão obrigatório (@main)

- Referencie as actions internas sempre pelo branch, nunca por SHA:
  - `uses: juninmd/base-actions/<action>@main`
  - `uses: juninmd/base-actions/.github/workflows/<arquivo>.yml@main`
- Não fixe `@<sha>` em `juninmd/base-actions`: a atualização é centralizada no
  `main` e passa a valer no próximo run.
- PRs cujos checks não iniciam por billing/spending limit são mesclados pelo bot central
  `juninmd/base-actions/.github/workflows/auto-merge-billing-blocked.yml`.
  Para impedir o merge automático de um PR, aplique a label `do-not-merge`.

## Gotchas

- Never commit the FIPE token, `.env`, `AMO_JWT_*` or `CWS_*` (release secrets).
- pnpm only; no npm or yarn lockfiles.
