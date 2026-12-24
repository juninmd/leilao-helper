# <img src="src/icons/icon.svg" alt="" width="36" align="top"> Leilão FIPE Helper

Extensão para **Chrome, Brave, Edge e Firefox** (Manifest V3) que mostra a **Tabela FIPE**, o **custo total**, o **lucro estimado** e o **lance máximo recomendado** em cada lote dos principais sites de leilão de veículos do Brasil.

Você abre a página do leilão como sempre. A extensão lê o título de cada lote, encontra o veículo na FIPE, soma lance, comissão e taxas, e coloca um card ao lado do lote com a conta pronta.

![Lista de lotes com o card da extensão](docs/screenshots/01-lista-lotes.png)

## Sumário

- [Instalação](#-instalação)
- [Sites suportados](#️-sites-suportados)
- [O que a extensão mostra](#-o-que-a-extensão-mostra)
- [Configurações (popup)](#️-configurações-popup)
- [Como a conta é feita](#-como-a-conta-é-feita)
- [Atualizações](#-atualizações)
- [APIs e privacidade](#-apis-e-privacidade)
- [Desenvolvimento](#️-desenvolvimento)
- [Versões e releases](#️-versões-e-releases)

## 🚀 Instalação

Baixe o pacote do seu navegador na [última release](https://github.com/juninmd/leilao-helper/releases/latest).

**Firefox (140 ou mais novo)**

1. Baixe `leilao-helper-X.Y.Z-firefox.xpi` (assinado pela Mozilla).
2. Arraste o arquivo para uma janela do Firefox e confirme.

As próximas versões instalam sozinhas.

**Chrome, Brave ou Edge**

1. Baixe `leilao-helper-X.Y.Z-chrome.zip` e extraia numa pasta fixa.
2. Abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta extraída.

Fora da Chrome Web Store o Chrome não atualiza a extensão sozinho. Quando sai versão nova, o ícone ganha um **↑** e o popup avisa. Para atualizar, extraia o `.zip` novo por cima da mesma pasta e clique em **Recarregar extensão** (aba API do popup).

## 🏛️ Sites suportados

| Site | Domínio |
|---|---|
| Freitas Leiloeiro | freitasleiloeiro.com.br |
| Copart Brasil | copart.com.br |
| Superbid | superbid.net / superbid.com.br |
| Sodré Santoro | sodresantoro.com.br |
| Mega Leilões | megaleiloes.com.br |
| VIP Leilões | vipleiloes.com.br |
| Zukerman Leilões | zukerman.com.br |
| Palácio dos Leilões | palaciodosleiloes.com.br |
| Parque dos Leilões | parquedosleiloes.com.br |
| Pestana Leilões | pestanaleiloes.com.br |
| Leilo | leilo.com.br |
| Kronberg Leilões | kronbergleiloes.com.br |
| Sato Leilões | satoleiloes.com.br |
| Leilões Judiciais | leiloesjudiciais.com.br |

O **Freitas** tem o parser mais maduro, homologado em lotes reais. Nos demais sites a extensão encontra os lotes pelo **texto**: todo título que se lê como veículo vira um card, em formatos como `Fiat Uno Mille 1.0 2012/2013`, `VW - Gol 1.0 12/13`, `CHEVROLET ONIX LT - ANO 2019` ou o formato do Detran `FIAT/UNO, 08/09`. Lance (`Lance atual`, `Maior lance`, `Lance inicial`…) e taxas (`Comissão do leiloeiro: 5%`, `Taxa administrativa`, `DSAL`, `Taxa de remoção`…) são lidos do próprio lote.

Os perfis desses sites foram escritos sem acesso ao HTML real de todos eles. Se um site não mostrar o card ou ler algum valor errado, abra uma issue com o link do lote. No próprio card, **A leitura saiu errada?** abre a issue já preenchida com o que a extensão leu (título, lance, taxas, versão); você revisa e envia no GitHub.

A Caixa não está na lista: o portal dela vende imóveis, e os veículos da Caixa vão a leilão por leiloeiros (vários deles listados acima).

| Lista em outro site | Lote em outro site |
|---|---|
| ![](docs/screenshots/21-outros-sites-lista.png) | ![](docs/screenshots/23-outros-sites-detalhe.png) |

## ✨ O que a extensão mostra

### No card de cada lote

- **FIPE automática**, na lista e na página de detalhe, com o modelo encontrado e o mês de referência da tabela.
- **Lucro estimado**: revenda menos o custo total. Verde com ▲ para lucro, laranja com ▼ para prejuízo.
- **Nota do negócio (0 a 100)** com veredito (*Excelente*, *Bom negócio*, *Apertado*, *Evite*). Serve para comparar lotes; quem decide é o edital.
- **Lance máximo recomendado**: o maior lance que ainda não dá prejuízo (ou que ainda bate sua meta de lucro), já com comissão e todas as taxas. Mostra a folga sobre o lance atual, ou *Inviável* quando as taxas fixas superam a FIPE.
- **Para onde vai a revenda**: barra que divide a revenda em lance, comissão, taxas e lucro.
- **Simulador de lance**: arraste o lance e veja lucro, nota e folga mudarem na hora.
- **Alertas de risco**: chips para sucata, sinistro, pequena monta, alagamento, incêndio, recuperado de roubo, chassi remarcado, sem documentação, Renajud, débitos por conta do comprador e outros. Frases negadas ("sem sinistro") e avisos genéricos repetidos em todo lote são ignorados.
- **Detalhamento dos custos** item a item, numa aba do card.
- **Meu lote** (página de detalhe): favorito, checklist de compra (edital, débitos, vistoria, documentação…), lance-alvo e anotações. Fica salvo só neste navegador.
- **Aviso de lance**: num lote favorito ou com lance-alvo, uma notificação do navegador avisa quando o lance passa do seu alvo ou do lance máximo. Vale para as abas do leilão abertas; a extensão não visita os sites sozinha. Desliga na aba Favoritos do popup.
- **Copiar resumo**: copia FIPE, custo total, lucro, lance máximo, riscos e o link do lote num texto pronto para mandar a um sócio.

| Simulador de lance | Detalhamento dos custos |
|---|---|
| ![](docs/screenshots/19-simulador-de-lance.png) | ![](docs/screenshots/11-detalhamento-custos.png) |

| Alertas de risco | Meu lote | Lance máximo |
|---|---|---|
| ![](docs/screenshots/15-alertas-de-risco.png) | ![](docs/screenshots/16-meu-lote.png) | ![](docs/screenshots/13-lance-maximo.png) |

### Na lista de lotes

- **Radar do leilão**: barra acima dos lotes com quantos têm FIPE, quantas oportunidades (nota 55 ou mais), quantos têm risco alto e qual é o melhor (selo *Melhor do leilão*).
- Ordena por **maior lucro** ou **maior nota** e filtra só as oportunidades, sem alterar o site (só muda a ordem visual).

![Radar do leilão](docs/screenshots/18-radar-do-leilao.png)

### Quando o nome não bate

O leilão costuma imprimir o nome do Detran, cortado e sem espaços (`HB20S 10M EVOLUTI`, `CRETA1TF`, `KGOO`). A extensão normaliza acentos, entende abreviações (`VW`, `GM`, `M.BENZ`, `I/` de importado), lê a motorização (`10` vira 1.0, `1016` vira 1.0 16v) e usa tabelas de de-para tiradas de lotes reais. Quando só a família do modelo casou, ou quando usou o ano vizinho, o card marca o resultado como **aproximado**.

Se mesmo assim não achar, ou se você preferir escolher, use **Selecionar veículo**: categoria (carro, moto, caminhão), marca, modelo e ano direto da tabela FIPE, com busca sem acento e navegação só pelo teclado. O diálogo já abre preenchido com o que foi detectado no lote e também informa o IPVA.

| Selecionar veículo | FIPE não encontrada | Limite da API |
|---|---|---|
| ![](docs/screenshots/06-modal-selecionar-veiculo.png) | ![](docs/screenshots/02-fipe-nao-encontrada.png) | ![](docs/screenshots/03-limite-api.png) |

Erros têm mensagem clara: FIPE não encontrada (mostra só os custos, sem lucro falso), limite da API e falta de conexão, com **Tentar novamente**. Desligando a chave **Auto** no card, a extensão para de consultar sozinha e você consulta lote a lote.

## ⚙️ Configurações (popup)

Clique no ícone da extensão. O popup tem quatro abas, e toda alteração vale na hora para as abas abertas.

| Custos | Sites | Favoritos | API e atualizações |
|---|---|---|---|
| ![](docs/screenshots/08-popup-config.png) | ![](docs/screenshots/22-popup-sites.png) | ![](docs/screenshots/17-popup-favoritos.png) | ![](docs/screenshots/20-popup-atualizacao.png) |

**Custos.** Valores usados quando o lote não informa o próprio valor. O que está escrito na página sempre tem prioridade.

| Campo | Padrão |
|---|---|
| Comissão do leiloeiro | 5% |
| Despesas adm./org./dep. | R$ 1.900,00 |
| Despesas de logística | R$ 1.416,00 |
| Guincho | R$ 1.500,00 |
| Custos extras (reparos etc.) | R$ 0,00 |
| Desconto na revenda sobre a FIPE | 0% |
| Lucro-alvo sobre o custo total | 0% |

Uma prévia ao vivo mostra o lance máximo de um carro de FIPE R$ 30.000 enquanto você mexe nos valores.

**Taxas por site.** No campo *Aplicar a*, escolha um site para dar a ele comissão, despesas, logística e guincho próprios. Campo vazio usa o padrão geral.

![Taxas por site](docs/screenshots/24-popup-taxas-por-site.png)

**Sites.** Liga ou desliga a extensão em cada site suportado.

**Favoritos.** Os lotes marcados em *Meu lote*, de qualquer site suportado, com o último cálculo do card (FIPE, lance, lance máximo e folga), o lance-alvo e o progresso do checklist. Ordena por mais recentes ou maior folga. A chave de aviso de lance fica aqui.

**API.** Token opcional da FIPE ([fipe.api.br](https://fipe.api.br)), contador da cota diária, verificação de atualizações e **Backup**: exporta e importa as configurações em `.json` (taxas, taxas por site e sites ativos). O token fica só neste navegador (`storage.local`, sem sincronizar com a conta) e não entra no backup.

## 🧮 Como a conta é feita

```
custo total  = lance + comissão + despesas adm. + logística + guincho
             + custos extras + ATPV-e (R$ 40) + IPVA (se o lote não diz "IPVA pago")
revenda      = FIPE × (1 − desconto na revenda)
lucro        = revenda − custo total
lance máximo = (revenda ÷ (1 + lucro-alvo) − custos fixos) ÷ (1 + comissão)
```

A nota parte do retorno sobre o custo total (`30 + 1,4 × retorno %`) e perde 12 pontos por alerta de risco alto e 4 por alerta leve.

São estimativas. Leia sempre o edital: ele manda nas taxas, nos débitos e nas condições do veículo.

## 🔄 Atualizações

A extensão consulta as releases deste repositório no GitHub a cada 12 horas. Quando há versão nova, o ícone mostra **↑** e o popup exibe:

- **O que mudou**: as notas da release;
- **Baixar**: o pacote certo para o seu navegador;
- **Instalar agora**: pede ao navegador a atualização na hora (Firefox e Chrome Web Store);
- **Ignorar esta versão**: esconde o aviso até sair uma versão mais nova.

**⚠️ Importante para segurança:** Manter a extensão sempre atualizada é crucial para evitar exposição a vulnerabilidades conhecidas. Como a extensão roda fora das lojas oficiais, recomendamos verificar periodicamente a [última release](https://github.com/juninmd/leilao-helper/releases/latest) ou usar o botão **Verificar atualizações** na aba API. Executar versões desatualizadas pode deixá-lo vulnerável a falhas já corrigidas nas releases subsequentes.

A verificação automática pode ser desligada na aba API. O botão **Verificar atualizações** funciona sempre.

## 🌐 APIs e privacidade

- **BrasilAPI** (`brasilapi.com.br/api/fipe`): marcas e modelos.
- **FIPE API v2** (`fipe.parallelum.com.br/api/v2`): anos e preços. Sem token o limite é de 500 consultas por dia; com o token gratuito de [fipe.api.br](https://fipe.api.br) sobe para 1.000.
- **GitHub** (`api.github.com`): só para checar se há versão nova.

Numa lista de lotes, a extensão consulta a FIPE só dos lotes perto da tela (os outros quando você rola), no máximo três ao mesmo tempo, para não gastar a cota diária com lotes que você não vê.

As respostas da FIPE ficam em cache local até a FIPE publicar a tabela do mês seguinte, então revisitar um lote não gasta cota. Se a API recusar por limite (429), a extensão usa a cópia guardada e pausa novas chamadas por 5 minutos.

A extensão não coleta dados. Configurações, favoritos e anotações ficam no armazenamento do próprio navegador.

## 🛠️ Desenvolvimento

Requisitos: Node.js 22 e pnpm 10.

```bash
pnpm install
pnpm build        # gera dist/
```

Para carregar a versão de desenvolvimento:

- **Chrome:** `chrome://extensions` → *Modo do desenvolvedor* → *Carregar sem compactação* → pasta do projeto.
- **Firefox:** `pnpm dev`, ou `about:debugging#/runtime/this-firefox` → *Carregar extensão temporária…* → `manifest.json`.

| Comando | O que faz |
|---|---|
| `pnpm build` / `pnpm watch` | Compila com tsup para `dist/` |
| `pnpm typecheck` | Checa os tipos da extensão e dos scripts de release |
| `pnpm test` | Testes unitários (vitest). Com `LIVE=1`, inclui chamadas às APIs reais |
| `pnpm test:e2e` | Build + Playwright: carrega a extensão num Chromium real e testa lista, detalhe, popup, erros, seletor e os outros sites. **Regera os prints de `docs/screenshots/`** usados neste README |
| `pnpm lint:ext` | `web-ext lint` do pacote |
| `pnpm dev` | Abre o Firefox com a extensão (web-ext) |

O e2e usa o Chromium do Playwright. Se ele estiver em outro caminho, aponte com `CHROME_PATH`.

### Estrutura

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

### Adicionar ou ajustar um site

1. Crie ou edite o perfil em `src/sites.ts`.
2. Inclua os domínios em `content_scripts` do `manifest.json` (o `tests/sites.test.ts` confere).
3. Adicione um caso nos testes e, se o layout for diferente, uma fixture em `e2e/fixtures.ts`.

Quando um nome de lote real não casar com a FIPE, adicione a entrada em `src/depara.ts` e um caso em `tests/model_match.test.ts`. Mais detalhes e convenções em [AGENTS.md](AGENTS.md).

## 🏷️ Versões e releases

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

### CI

| Workflow | O que checa |
|---|---|
| `ci.yml` | Typecheck, testes unitários, build, `web-ext lint` e e2e no Chromium |
| `validate.yml` | Validação do PR e auditoria de dependências (nível `high` bloqueia) |
| `security.yml` | Gitleaks no histórico git (push) |
| `sast.yml` | Análise estática (Semgrep), por enquanto só como relatório |
| `comments-scan.yml` | Gitleaks + TruffleHog em issues, PRs, reviews e comentários |
| `release.yml` | Versão, pacotes e release a cada push no `master` |

---

Licença ISC.
