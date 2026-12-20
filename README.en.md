# Booster Reports

[Português](README.md)

A report editor that runs in the browser. Pick a template, bring your spreadsheet and download the PDF. No code to write. For now it runs only on your own machine, with no sign-in and no outside service. The interface is in Portuguese; English comes later.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/editor-escuro.png">
  <img alt="Editor with a delivery manifest open" src="docs/editor.png">
</picture>

## What it does today

- **Ready-made templates:** delivery manifest, payslip, sales with subtotals and management summary.
- **Block editor:** text, image, field grid, table with groups and subtotals, chart, two columns, signature, barcode or QR code, page break, header and footer.
- **CSV or JSON data:** the system matches your columns to the ones the report uses, and you confirm.
- **Calculations between totals** and **one copy per person**, per destination or per any other column.
- **PDFs of up to 10,000 rows**, with the table header repeated on every page.
- **Light and dark theme**, following the computer. The PDF is always light.
- **Saved reports** in the database on your machine, no account needed. PDFs are kept for 7 days.

## Run it

You need Docker with Compose, on x86-64 Linux or WSL.

```sh
./infra/new-env.sh            # creates .env with random passwords
docker compose up -d --build
```

Open http://localhost:8088. The internet is only needed to build the images; after that, everything works offline.

There is no sign-in: anyone using this computer sees every saved report. That is why the port only opens to the machine itself. Do not expose it to the network.

## How it works

```mermaid
flowchart LR
  P[Browser] --> T[Traefik]
  T --> W[React site]
  T --> A[NestJS API]
  A --> PG[(PostgreSQL)]
  A --> S[(S3 storage)]
  A --> R[(Redis queue)]
  R --> G1[Worker 1]
  R --> G2[Worker 2]
  G1 & G2 --> F[Fagus]
  G1 & G2 -. if Fagus fails .-> C[Chromium]
  G1 & G2 --> S
```

- **One renderer.** `packages/core` turns a report into HTML. The editor, the PDF and the tests share that code, so the page on screen is the page on paper.
- **The server never accepts HTML.** It receives the report structure, validates it with Zod and renders it itself. Neither engine runs JavaScript or reaches the internet.
- **Two PDF engines behind one interface.** [Fagus](https://github.com/nforst/fagus), written in Rust, does the work. If it fails or runs out of time, the same job goes to Chromium through [Gotenberg](https://gotenberg.dev).
- **Priority queue.** People waiting on screen go ahead of batches. If a worker dies, its job returns to the queue. Each job gets up to 3 attempts.

The **Fila** (queue) screen shows this live: generate 100 PDFs, ask for one in the middle and kill a worker.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/fila-escuro.png">
  <img alt="Queue with all 100 PDFs completed after a worker failure" src="docs/fila.png">
</picture>

## Performance

Measured on a Ryzen 9 5950X with 2 workers, each limited to 1 core. Total runs from the request to the finished PDF.

| Report | Pages | Fagus | Total | Chromium |
|---|---:|---:|---:|---:|
| 16-row manifest | 1 | 0.01 s | 0.2 s | 0.3 s |
| 1,000 rows | 29 | 0.2 s | 0.3 s | 0.7 s |
| 10,000 rows | 278 | 2.1 s | 2.4 s | 16.3 s |

A batch of 100 PDFs with 1,000 rows each finishes in about 11 seconds.

## Development

Node and pnpm versions are in `mise.toml`.

```sh
pnpm install
pnpm build
pnpm check   # types
pnpm test    # unit tests
```

The browser tests run against the live stack:

```sh
pnpm exec playwright install chromium
pnpm test:e2e
```

| Folder | Contents |
|---|---|
| `packages/core` | Blocks, templates, spreadsheet parsing and HTML rendering |
| `apps/web` | Site, in React and Vite |
| `apps/api` | API and workers, in NestJS |
| `infra` | Docker images, nginx and Traefik |
| `tests` | Browser tests |

## Roadmap

1. API to generate PDFs from other systems, report versions and an Advanced tab with HTML and CSS.
2. Data from APIs and PostgreSQL.
3. Limited AI help.
4. Going online, with sign-in, usage limits, invites and roles.

## License

[MIT](LICENSE). The Barlow font uses the [SIL Open Font License](packages/core/fonts/OFL.txt).
