# Desenvolvimento

Para carregar a versão de desenvolvimento:

- **Chrome:** `chrome://extensions` → *Modo do desenvolvedor* → *Carregar sem compactação* → pasta do projeto.
- **Firefox:** `pnpm dev`, ou `about:debugging#/runtime/this-firefox` → *Carregar extensão temporária…* → `manifest.json`.

Os comandos estão no [README](../README.md#️-desenvolvimento). O e2e e o `pnpm screenshots` precisam de um Chromium ou Chrome completo (o `chrome-headless-shell` não carrega extensão). Aponte o seu com `CHROME_PATH=/caminho/do/chrome`. O e2e não toca nos sites nem nas APIs: tudo é simulado em `e2e/fixtures.ts`. `LIVE=1` liga os testes que chamam as APIs reais.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `src/content_script.ts` | Card injetado nas páginas, radar, modo manual e erros |
| `src/sites.ts` | Um perfil por site suportado (domínios, URL do lote, seletores) |
| `src/vehicle_text.ts`, `src/page_parse.ts` | Título → marca/modelo/ano; lance e taxas lidos do texto |
| `src/model_match.ts`, `src/depara.ts` | Match com a FIPE e tabelas de de-para |
| `src/fipe_service.ts`, `src/fipe_http.ts`, `src/persistent_cache.ts` | Consulta, cache e pausa no limite da API |
| `src/lib.ts` | Cálculos puros (custo, lucro, nota, lance máximo) |
| `src/share.ts` | Texto de *Copiar resumo* e link de *A leitura saiu errada?* |
| `src/bid_alerts.ts` | Regra do aviso de lance (virada acima do alvo ou do máximo) |
| `src/risks.ts`, `src/radar.ts` | Alertas de risco e radar do leilão |
| `src/vehicle_picker.ts`, `src/combobox.ts`, `src/search.ts` | Diálogo *Selecionar veículo* |
| `src/lot_store.ts`, `src/lot_notes.ts` | Favoritos, checklist e anotações (*Meu lote*) |
| `src/settings.ts`, `src/popup.*`, `src/popup_extras.ts` | Configurações, taxas por site, sites ativos e backup |
| `src/storage.ts` | Ponte para `chrome.storage` (callbacks e promises) e detecção de contexto invalidado |
| `src/update_check.ts`, `src/background.ts` | Verificação de atualizações no GitHub |
| `scripts/release*.mts` | Versão, notas e pacotes da release |
| `tests/`, `e2e/` | Testes unitários e e2e (fixtures dos sites) |

## Adicionar ou ajustar um site

1. Crie ou edite o perfil em `src/sites.ts`.
2. Inclua os domínios em `content_scripts` do `manifest.json` (o `tests/sites.test.ts` confere).
3. Adicione um caso nos testes e, se o layout for diferente, uma fixture em `e2e/fixtures.ts`.

Quando um nome de lote real não casar com a FIPE, adicione a entrada em `src/depara.ts` e um caso em `tests/model_match.test.ts`. Mais detalhes e convenções em [AGENTS.md](../AGENTS.md).

## Versões e releases

A versão sai dos commits no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/):

| Commit | Versão |
|---|---|
| `feat: …` | minor (1.2.0 → 1.3.0) |
| `fix: …`, `perf: …`, `revert: …` | patch (1.2.0 → 1.2.1) |
| `feat!: …` ou rodapé `BREAKING CHANGE:` | major (1.2.0 → 2.0.0) |
| `chore`, `docs`, `ci`, `test`, `refactor`, `style`, `build` | sem release |

A cada push no `master`, o workflow `release.yml` roda os testes, gera os pacotes, cria a tag `vX.Y.Z` e publica a release com notas agrupadas e os arquivos:

- `leilao-helper-X.Y.Z-chrome.zip`;
- `leilao-helper-X.Y.Z-firefox.xpi` assinado na AMO (canal *unlisted*) e `updates.json`, quando existem os segredos `AMO_JWT_ISSUER` e `AMO_JWT_SECRET`;
- envio para a Chrome Web Store, quando existem `CWS_EXTENSION_ID`, `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET` e `CWS_REFRESH_TOKEN`.

A tag é a fonte da versão: não faça commit de bump no `manifest.json`. Para testar o empacotamento localmente: `pnpm build && pnpm release next && pnpm release package 1.2.3`.

## CI

| Workflow | O que checa |
|---|---|
| `ci.yml` | Typecheck, testes unitários, build, `web-ext lint` e e2e no Chromium |
| `validate.yml` | Validação do PR e auditoria de dependências (nível `high` bloqueia) |
| `security.yml` | Gitleaks no histórico git (push) |
| `sast.yml` | Análise estática (Semgrep), por enquanto só como relatório |
| `comments-scan.yml` | Gitleaks + TruffleHog em issues, PRs, reviews e comentários |
| `release.yml` | Versão, pacotes e release a cada push no `master` |
