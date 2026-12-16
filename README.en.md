# Booster Reports

[Português](README.md)

A report editor that runs in the browser. Pick a template, bring your spreadsheet and download the PDF. Nothing to install, no code to write. The interface is in Portuguese; English comes later.

![Editor with a delivery manifest open](docs/editor.png)

## What it does today

- **Ready-made templates:** delivery manifest, payslip, sales with subtotals and management summary.
- **Block editor:** text, image, field grid, table with groups and subtotals, chart, two columns, signature, barcode or QR code, page break, header and footer.
- **CSV or JSON data:** the system matches your columns to the ones the report uses, and you confirm.
- **Calculations between totals** and **one copy per person**, per destination or per any other column.
- **PDFs of up to 10,000 rows**, with the table header repeated on every page.
- **Without an account:** 5 PDFs per hour, deleted after 1 hour. **With a Google account:** saved reports and 200 PDFs per month, kept for 7 days.

## Run it

You need Docker with Compose, on x86-64 Linux or WSL.

```sh
./infra/new-env.sh            # creates .env with random passwords
docker compose up -d --build
```

Open http://localhost:8088. Google sign-in stays off until you set `GOOGLE_CLIENT_ID` in `.env`. The authorized origin at Google must match `PUBLIC_URL`.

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
- **Priority queue.** People waiting on screen go ahead of batches. If a worker dies, its job returns to the queue. Each job gets up to 3 attempts, and failures do not count against the limit.

The **Fila** (queue) screen shows this live: generate 100 PDFs, ask for one in the middle and kill a worker.

![Queue with a batch of 100 PDFs running](docs/fila.png)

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

The browser tests run against the live stack. They generate many PDFs, so raise the per-address limit first:

```sh
pnpm exec playwright install chromium
IP_HOURLY_LIMIT=100000 DEMO_HOURLY_LIMIT=1000 docker compose up -d
pnpm test:e2e
docker compose up -d   # back to the normal limits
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
3. Invites, roles and limited AI help.

## License

[MIT](LICENSE). The Barlow font uses the [SIL Open Font License](packages/core/fonts/OFL.txt).
