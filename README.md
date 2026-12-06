# Countersign

A trust layer for conversational commerce. Every business AI agent carries proof that a verified,
accountable entity stands behind it. Any buyer or buyer-agent can check that proof in one tap or one
API call before paying, and every checkout leaves an anchored Trust Receipt for disputes. Built on
Concordium's Agent Registry (CIS-8004) and zero-knowledge identity layer, **testnet only**.

> A Countersign verdict confirms an accountable verified entity stands behind the agent. It does not
> vouch for goods, prices or agent code.

- Product spec: [`docs/SPEC.md`](docs/SPEC.md)
- Build brief: [`CLAUDE.md`](CLAUDE.md)
- Decisions, verified Concordium calls, phase checklists: [`docs/DECISIONS.md`](docs/DECISIONS.md)
- Demo script: [`docs/DEMO.md`](docs/DEMO.md)

## Public testnet demo

|                          |                                                                               |
| ------------------------ | ----------------------------------------------------------------------------- |
| App                      | https://countersign-web.fly.dev                                               |
| Trust API                | https://countersign-trust.fly.dev                                             |
| Shop                     | https://countersign-web.fly.dev/shop                                          |
| Verified check           | https://countersign-web.fly.dev/verify/JyP9YGLfHqYxwH3ktm562?channel=web      |
| Clone (channel mismatch) | https://countersign-web.fly.dev/verify/JyP9YGLfHqYxwH3ktm562?channel=whatsapp |

The reference seller is Concordium testnet fixture token 1000 (card name Bob, channel `web`). That link is seed data, not a ZK proof. The trust service loads testnet anchor account `3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4` from `ANCHOR_WALLET_EXPORT_B64`. Live receipt [rcpt_96199102f01d4963](https://countersign-web.fly.dev/receipts/rcpt_96199102f01d4963) is anchored: RegisterData [`310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf`](https://ccdexplorer.io/testnet/transaction/310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf), block 51,730,880. A console proof request is anchored: RegisterData [`c8d77fd5aac79a5c0807a8d60d970aa5fd93af7a031657277fe75755448aa1bc`](https://ccdexplorer.io/testnet/transaction/c8d77fd5aac79a5c0807a8d60d970aa5fd93af7a031657277fe75755448aa1bc), block 51,730,891. Checkout still uses `MockProtocolLevelLocks`. There is no LEI path. A full wallet presentation (`verifyWithNode` and a VAA) from the console has not been completed.

Redeploy from this repo with `flyctl` authenticated (`FLY_API_TOKEN`):

```bash
fly deploy --config fly.trust.toml --remote-only --ha=false --yes
fly deploy --config fly.web.toml --remote-only --ha=false --yes
```

`BUYER_REF_HASH_SALT` and `DEMO_SELLER_API_KEY` are secrets on `countersign-trust`. The same key is `SELLER_API_KEY` on `countersign-web`. `fly mpg attach` sets `DATABASE_URL`. Do not commit those values.

The anchor account is the same Browser Wallet `.export` used locally as `ANCHOR_WALLET_EXPORT_PATH`. On Fly it is the secret `ANCHOR_WALLET_EXPORT_B64`, already set on `countersign-trust`. A plain `fly secrets set` updates the running machine. Add `--stage` only when the new value should wait for the next trust deploy. Do not commit the file or print the export.

```bash
fly secrets set --app countersign-trust \
  ANCHOR_WALLET_EXPORT_B64="$(base64 < ./secrets/anchor-account.export | tr -d '\n')"
```

## Layout

```
apps/web            Next.js — Merchant Console (`/console`) and public Verify page (`/verify/:badge`)
apps/trust-service  Fastify — Verify API, MCP server, proofs, receipts (@concordium/web-sdk)
apps/seller-agent   Reference seller dialogue, used by the web shop at `/shop`
packages/shared     Verdict types, zod schemas, Concordium constants
packages/widget     Embeddable verify widget, served at `/widget.js`
infra/              docker-compose for local Postgres and Redis; fly/ for the public demo
```

## Quick start

Requires Node ≥ 22.12 and pnpm 10.

```bash
pnpm install
cp .env.example .env
pnpm infra:up                  # Postgres + Redis (Docker)
pnpm db:migrate                # apply apps/trust-service/src/db/sql
pnpm --filter @countersign/trust-service dev   # http://localhost:4000/healthz
pnpm --filter @countersign/web dev             # http://localhost:3000/console
pnpm check                     # format, lint, typecheck, test
pnpm test:e2e                  # Playwright onboarding smoke (needs Chromium)
```

Phase 0 spikes against testnet are described in `docs/DECISIONS.md` (`pnpm spike:registry`,
`pnpm spike:proof`, `pnpm spike:anchor`).

A public check is `GET http://localhost:4000/verify/<badge>?channel=web` (HTTP 200 with a verdict
either way). The page is `/verify/<badge>`. Buyer agents call the `verify_agent` tool at
`POST /mcp`. After changing the widget, rebuild the file the console hands out:

```bash
pnpm --filter @countersign/widget build   # writes apps/web/public/widget.js
```

The reference seller is [http://localhost:3000/shop](http://localhost:3000/shop). Accepting an offer
calls `POST /receipts`. Paying records a mock Protocol-Level Locks reference and an x402 requirement
for testnet USDR. The dispute page is `/receipts/<id>`.
