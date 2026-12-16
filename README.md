# Booster Reports

[English](README.en.md)

Editor de relatórios no navegador. Você escolhe um modelo, traz a sua planilha e baixa o PDF, sem instalar nada e sem escrever código.

![Editor com um romaneio de carga aberto](docs/editor.png)

## O que já faz

- **Modelos prontos:** romaneio de carga, contracheque, vendas com subtotais e resumo gerencial.
- **Editor de blocos:** texto, imagem, quadro de campos, tabela com grupos e subtotais, gráfico, duas colunas, assinatura, código de barras ou QR, quebra de página, cabeçalho e rodapé.
- **Planilha CSV ou JSON:** o sistema liga as colunas da sua planilha às do relatório e você confere.
- **Contas entre totais** e **uma via por pessoa**, por destino ou por qualquer outra coluna.
- **PDF de até 10.000 linhas**, com o título da tabela repetido em cada página.
- **Sem conta:** 5 PDFs por hora, apagados em 1 hora. **Com conta Google:** relatórios salvos e 200 PDFs por mês, guardados por 7 dias.

## Rodar na sua máquina

Precisa do Docker com Compose, em Linux x86-64 ou no WSL.

```sh
./infra/new-env.sh            # cria o .env com senhas aleatórias
docker compose up -d --build
```

Abra http://localhost:8088. O login com Google fica desligado até você preencher `GOOGLE_CLIENT_ID` no `.env`. No Google, a origem autorizada precisa ser igual a `PUBLIC_URL`.

## Como funciona

```mermaid
flowchart LR
  P[Navegador] --> T[Traefik]
  T --> W[Site React]
  T --> A[API NestJS]
  A --> PG[(PostgreSQL)]
  A --> S[(Arquivos S3)]
  A --> R[(Fila no Redis)]
  R --> G1[Gerador 1]
  R --> G2[Gerador 2]
  G1 & G2 --> F[Fagus]
  G1 & G2 -. se o Fagus falhar .-> C[Chromium]
  G1 & G2 --> S
```

- **Um desenho só.** `packages/core` transforma o relatório em HTML. O editor, o PDF e os testes usam o mesmo código, então a folha na tela é a folha impressa.
- **O servidor não aceita HTML.** Ele recebe a estrutura do relatório, confere com Zod e desenha ele mesmo. Nenhum motor roda JavaScript nem acessa a internet.
- **Dois motores de PDF, uma interface.** O [Fagus](https://github.com/nforst/fagus), em Rust, faz o trabalho. Se ele falhar ou passar do tempo, o mesmo pedido vai para o Chromium, pelo [Gotenberg](https://gotenberg.dev).
- **Fila com prioridade.** Quem espera na tela passa na frente dos lotes. Se um gerador cair, o pedido volta para a fila. Cada pedido tem até 3 tentativas, e o que falha não conta no limite.

A tela **Fila** mostra tudo isso ao vivo: gere 100 PDFs, peça um no meio e derrube um gerador.

![Fila com um lote de 100 PDFs em andamento](docs/fila.png)

## Desempenho

Medido em um Ryzen 9 5950X com 2 geradores, cada um limitado a 1 núcleo. O total vai do pedido ao PDF pronto.

| Relatório | Páginas | Fagus | Total | Chromium |
|---|---:|---:|---:|---:|
| Romaneio de 16 linhas | 1 | 0,01 s | 0,2 s | 0,3 s |
| 1.000 linhas | 29 | 0,2 s | 0,3 s | 0,7 s |
| 10.000 linhas | 278 | 2,1 s | 2,4 s | 16,3 s |

Um lote de 100 PDFs de 1.000 linhas termina em cerca de 11 segundos.

## Desenvolver

As versões do Node e do pnpm estão no `mise.toml`.

```sh
pnpm install
pnpm build
pnpm check   # tipos
pnpm test    # testes de unidade
```

Os testes no navegador usam o sistema no ar. Eles geram muitos PDFs, então o limite por endereço precisa subir:

```sh
pnpm exec playwright install chromium
IP_HOURLY_LIMIT=100000 DEMO_HOURLY_LIMIT=1000 docker compose up -d
pnpm test:e2e
docker compose up -d   # volta aos limites normais
```

| Pasta | O que tem |
|---|---|
| `packages/core` | Blocos, modelos, leitura de planilha e o desenho em HTML |
| `apps/web` | Site, em React e Vite |
| `apps/api` | API e geradores, em NestJS |
| `infra` | Imagens Docker, nginx e Traefik |
| `tests` | Testes no navegador |

## Próximas etapas

1. API para gerar PDF de outros sistemas, versões do relatório e aba Avançado, com HTML e CSS.
2. Dados vindos de API e de PostgreSQL.
3. Convites, papéis e ajuda de IA com limite.

## Licença

[MIT](LICENSE). A fonte Barlow usa a [SIL Open Font License](packages/core/fonts/OFL.txt).
