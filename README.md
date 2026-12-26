# <img src="src/icons/icon.svg" alt="" width="36" align="top"> Leilão FIPE Helper

Extensão para **Chrome, Brave, Edge e Firefox** (Manifest V3) que mostra a **Tabela FIPE**, o **custo total**, o **lucro estimado** e o **lance máximo recomendado** em cada lote dos principais sites de leilão de veículos do Brasil.

Você abre a página do leilão como sempre. A extensão lê o título de cada lote, encontra o veículo na FIPE, soma lance, comissão e taxas, e coloca um card ao lado do lote com a conta pronta.

[![Baixar](https://img.shields.io/github/v/release/juninmd/leilao-helper?style=for-the-badge&label=baixar&color=43e5a0&labelColor=0c1022)](https://github.com/juninmd/leilao-helper/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/juninmd/leilao-helper/ci.yml?branch=master&style=for-the-badge&label=ci&labelColor=0c1022)](https://github.com/juninmd/leilao-helper/actions/workflows/ci.yml)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-9d8cff?style=for-the-badge&labelColor=0c1022)
![Licença ISC](https://img.shields.io/badge/licen%C3%A7a-ISC-9d8cff?style=for-the-badge&labelColor=0c1022)

![Lista de quatro lotes com o card da extensão: três com lucro, um com prejuízo, e o radar do leilão no topo](.github/assets/screenshots/lista.png)

<sub>Os prints são da extensão rodando sobre uma página de leilão fictícia, com preços de exemplo.</sub>

**Ir para:** [Por que usar](#por-que-usar) · [Tour](#tour) · [Instalação](#-instalação) · [Sites suportados](#️-sites-suportados) · [Como a conta é feita](#-como-a-conta-é-feita) · [Configurações](#️-configurações-popup) · [Privacidade](#-apis-e-privacidade) · [Limitações](#limitações) · [Desenvolvimento](#️-desenvolvimento)

## Por que usar

- **Sabe até onde ir.** O lance máximo já desconta comissão, taxas, guincho e a sua meta de lucro.
- **Compara a página inteira.** O radar conta as oportunidades, aponta o melhor lote e ordena por lucro ou por nota.
- **Avisa do que está escrito em letra miúda.** Sucata, sinistro, alagamento, Renajud, chassi remarcado e outros viram alerta no card.
- **Entende o nome do Detran.** `HB20S 10M EVOLUTI`, `CRETA1TF` ou `M.BENZ` encontram o modelo certo; quando a versão é um palpite, o card diz *aproximado*.
- **Fica no seu navegador.** Sem conta e sem coleta de dados; favoritos e anotações não saem da máquina.

## Tour

<table>
<tr>
<td colspan="2"><img src=".github/assets/screenshots/radar.png" alt="Radar ordenado por maior lucro, com o lote de prejuízo esmaecido" /><br/><b>Radar do leilão</b><br/>Quantos lotes têm FIPE, quantas oportunidades (nota 55 ou mais) e quantos têm risco alto. Ordena e filtra só na tela, sem alterar o site.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src=".github/assets/screenshots/custos.png" alt="Card com o detalhamento dos custos aberto" /><br/><b>Custos e simulador</b><br/>Cada custo item a item. Arraste o lance no simulador e veja lucro, nota e folga mudarem na hora.</td>
<td width="50%" valign="top"><img src=".github/assets/screenshots/meu-lote.png" alt="Card com a aba Meu lote aberta: favorito, checklist, lance-alvo e anotações" /><br/><b>Meu lote</b><br/>Favorito, checklist de compra, lance-alvo e anotações, salvos só neste navegador.</td>
</tr>
<tr>
<td width="50%" valign="top"><img src=".github/assets/screenshots/riscos.png" alt="Card de um Onix com alerta de sinistro" /><br/><b>Alertas de risco</b><br/>Palavras de risco no texto do lote. Frases negadas (sem sinistro) e avisos genéricos repetidos em todo lote são ignorados.</td>
<td width="50%" valign="top"><img src=".github/assets/screenshots/selecionar-veiculo.png" alt="Diálogo Selecionar veículo com marca, modelo e ano preenchidos" /><br/><b>Selecionar veículo</b><br/>Quando o nome não bate, escolha direto da tabela FIPE, com busca sem acento e só pelo teclado se quiser.<br/><br/>
<img src=".github/assets/screenshots/fipe-nao-encontrada.png" alt="Card avisando que a FIPE não foi encontrada" /><br/><b>Sem lucro falso</b><br/>Se a FIPE não foi encontrada, a cota acabou ou a conexão caiu, o card diz isso e mostra só os custos.</td>
</tr>
</table>

Também no card:

- **Aviso de lance:** num lote favorito ou com lance-alvo, uma notificação avisa quando o lance passa do seu alvo ou do lance máximo. Vale para as abas do leilão abertas; a extensão não visita os sites sozinha.
- **Copiar resumo:** FIPE, custo total, lucro, lance máximo, riscos e o link do lote num texto pronto para mandar a um sócio.
- **Auto:** desligue a chave e a extensão só consulta o lote que você pedir.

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

## ⚙️ Configurações (popup)

Clique no ícone da extensão. Toda alteração vale na hora para as abas abertas.

| Custos | Sites | Favoritos | API |
|---|---|---|---|
| ![Aba Custos](.github/assets/screenshots/popup-custos.png) | ![Aba Sites](.github/assets/screenshots/popup-sites.png) | ![Aba Favoritos com dois lotes](.github/assets/screenshots/popup-favoritos.png) | ![Aba API](.github/assets/screenshots/popup-api.png) |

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

**Sites.** Liga ou desliga a extensão em cada site suportado.

**Favoritos.** Os lotes marcados em *Meu lote*, de qualquer site suportado, com o último cálculo do card (FIPE, lance, lance máximo e folga), o lance-alvo e o progresso do checklist. Ordena por mais recentes ou maior folga. A chave de aviso de lance fica aqui.

**API.** Token opcional da FIPE ([fipe.api.br](https://fipe.api.br)), contador da cota diária, verificação de atualizações e **Backup**: exporta e importa as configurações em `.json` (taxas, taxas por site e sites ativos). O token fica só neste navegador (`storage.local`, sem sincronizar com a conta) e não entra no backup.

## Como funciona

```mermaid
flowchart LR
  P[Página do leilão] --> S["sites.ts<br/>acha os lotes"]
  S --> V["vehicle_text.ts, page_parse.ts<br/>veículo, lance e taxas"]
  V --> F["fipe_service.ts<br/>3 consultas por vez"]
  F <--> C["persistent_cache.ts<br/>vale até a próxima tabela"]
  F --> M["model_match.ts, depara.ts<br/>escolhe o modelo"]
  F <-->|marcas e modelos| B[(BrasilAPI)]
  F <-->|anos e preços| A[(API FIPE v2)]
  M --> L["lib.ts<br/>custo, lucro, nota, lance máximo"]
  L --> K["content_script.ts<br/>card no lote"]
  L --> R["radar.ts<br/>resumo da página"]
```

## 🔄 Atualizações

A extensão consulta as releases deste repositório no GitHub a cada 12 horas. Quando há versão nova, o ícone mostra **↑** e o popup exibe:

- **O que mudou**: as notas da release;
- **Baixar**: o pacote certo para o seu navegador;
- **Instalar agora**: pede ao navegador a atualização na hora (Firefox e Chrome Web Store);
- **Ignorar esta versão**: esconde o aviso até sair uma versão mais nova.

> [!IMPORTANT]
> Mantenha a extensão atualizada: correções de segurança só chegam em versões novas. Fora da Chrome Web Store o Chrome não atualiza sozinho.

A verificação automática pode ser desligada na aba API. O botão **Verificar atualizações** funciona sempre.

## 🌐 APIs e privacidade

- **BrasilAPI** (`brasilapi.com.br/api/fipe`): marcas e modelos.
- **FIPE API v2** (`fipe.parallelum.com.br/api/v2`): anos e preços. Sem token o limite é de 500 consultas por dia; com o token gratuito de [fipe.api.br](https://fipe.api.br) sobe para 1.000.
- **GitHub** (`api.github.com`): só para checar se há versão nova.

Numa lista de lotes, a extensão consulta a FIPE só dos lotes perto da tela (os outros quando você rola), no máximo três ao mesmo tempo, para não gastar a cota diária com lotes que você não vê.

As respostas da FIPE ficam em cache local até a FIPE publicar a tabela do mês seguinte, então revisitar um lote não gasta cota. Se a API recusar por limite (429), a extensão usa a cópia guardada e pausa novas chamadas por 5 minutos.

A extensão não coleta dados. Configurações, favoritos e anotações ficam no armazenamento do próprio navegador.

## Limitações

- As contas são estimativas. O edital manda nas taxas, nos débitos e nas condições do veículo.
- Só o Freitas foi conferido em lotes reais. Nos outros sites a leitura é pelo texto e pode errar; use **A leitura saiu errada?**.
- O alerta de risco lê palavras do lote. Não consulta Detran, Renajud nem laudo.
- A FIPE é uma média nacional: estado, quilometragem e região não entram na conta.
- O aviso de lance só funciona com a aba do leilão aberta.

## 🛠️ Desenvolvimento

Requisitos: Node.js 22 e pnpm 10.

```bash
pnpm install        # dependências, pelo lockfile
pnpm build          # compila para dist/
pnpm typecheck      # tipos da extensão e dos scripts de release
pnpm test           # testes unitários
pnpm test:e2e       # carrega a extensão num Chromium real; regera docs/screenshots/
pnpm lint:ext       # validação do pacote (web-ext)
pnpm screenshots    # regera os prints deste README
pnpm dev            # abre o Firefox com a extensão
```

Para carregar no Chrome: `chrome://extensions` → *Modo do desenvolvedor* → *Carregar sem compactação* → pasta do projeto.

| Documento | Conteúdo |
|---|---|
| [docs/desenvolvimento.md](docs/desenvolvimento.md) | Mapa do código, como adicionar um site, versões, releases e CI |
| [AGENTS.md](AGENTS.md) | Convenções e armadilhas, para pessoas e agentes de código |

Commits seguem [Conventional Commits](https://www.conventionalcommits.org/pt-br/): `feat` e `fix` no `master` publicam versão nova.

## Licença

ISC. Veja [LICENSE](LICENSE).
