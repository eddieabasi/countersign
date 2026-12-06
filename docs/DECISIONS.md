# Decisions and build log

Running record of what was verified, what changed from `CLAUDE.md`, and why. Newest phase first.

---

## Phase 4 — Public testnet demo on Fly (2026-12-05)

### Checklist

- [x] Seed the reference seller against testnet fixture token 1000
- [x] Fly app `countersign-web` (console, verify, shop, receipts)
- [x] Fly app `countersign-trust` (verify API, MCP, receipts) with Redis on the same machine
- [x] Fly Managed Postgres (`countersign-db`, Postgres 16, Amsterdam)
- [x] Live RegisterData from the deployed service. Testnet anchor account `3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4` is loaded from `ANCHOR_WALLET_EXPORT_B64` (2026-12-06). Receipt `rcpt_96199102f01d4963` is `anchored`: tx `310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf`, block 51,730,880, https://ccdexplorer.io/testnet/transaction/310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf
- [x] Deployed `POST /merchants/proof-request` anchors a RegisterData. Tx `c8d77fd5aac79a5c0807a8d60d970aa5fd93af7a031657277fe75755448aa1bc`, block 51,730,891, https://ccdexplorer.io/testnet/transaction/c8d77fd5aac79a5c0807a8d60d970aa5fd93af7a031657277fe75755448aa1bc
- [ ] A full live wallet presentation through the deployed console (`verifyWithNode` + VAA). The proof request above is anchored. No presentation has been returned, so no VAA is anchored.

### Decisions

- **D33 — The public demo is two Fly apps plus managed Postgres.** Web is `https://countersign-web.fly.dev`. Trust is `https://countersign-trust.fly.dev`. Both are `shared` CPUs in `ams` (web 512 MB, trust 1 GB) with `min_machines_running = 1` so a visitor does not wait for a cold start. Deploy with `--ha=false`: the default creates a spare machine, and this organization is capped at 3 machines. Redis is a local process in the trust image (`REDIS_URL=redis://127.0.0.1:6379`) because the cache is disposable. Postgres is Fly Managed Postgres (`countersign-db`, plan dev-256, Postgres 16, Amsterdam), attached as `DATABASE_URL`. `REGISTRY_SOURCE=chain` so verdicts read CIS-8004 over gRPC from a network that can reach port 20000 (B1 does not apply on Fly). Confirmed from the deployed service on 2026-12-05: fixture token 1000 is `VERIFIED` on `web`, `channel_mismatch` on `whatsapp`, and unknown badge `JyP9V5dupAgxNyUmSS4CG` is `not_found`. `NODE_OPTIONS=--dns-result-order=ipv4first` prefers an IPv4 node address.
- **D34 — The shop is pre-linked to fixture token 1000, and that link is labelled as seed.** Badge `JyP9YGLfHqYxwH3ktm562`, card name Bob, owner `3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU`, channel `web` only. `audit_record_ref` is `demo-seed:fixture-token-1000`, not a transaction hash. `DEMO_SEED=1` runs `seedDemoFixture` on boot; a second boot does not insert another row. The seller API key is `DEMO_SELLER_API_KEY` on the trust app and `SELLER_API_KEY` on the web app. Only the SHA-256 is stored. The key is not committed and not sent to the browser. `?channel=whatsapp` is the clone (channel mismatch). `NEXT_PUBLIC_ALLOW_DEMO_WALLET` stays `0`.
- **D35 — `NEXT_PUBLIC_*` is set at image build time.** Fly build args on `countersign-web` set the trust origin, the app origin, the fixture badge, the stall name `Bob`, and `NEXT_PUBLIC_PUBLIC_DEMO=1`. The stall name defaults to `Ada Stall` when the variable is unset, which is what Playwright asserts.
- **D36 — The anchor export reaches Fly as base64, not as a file in the image.** `ANCHOR_WALLET_EXPORT_B64` is decoded at process start into a `0600` file under the temp directory, checked with `loadAnchorAccount`, then removed from the config object and from `process.env`. The value is never logged. A non-testnet export is still refused. When the variable is unset, `ANCHOR_WALLET_EXPORT_PATH` behaves as before. When both are set, the secret wins. A plain `fly secrets set` updates the running machine; `--stage` waits for the next trust deploy. Confirmed on `countersign-trust` on 2026-12-06: the variable was non-empty and `loadAnchorAccount` accepted a testnet export. See D37.
- **D37 — Two RegisterData transactions from the deployed anchor account landed on testnet (2026-12-06).** Account `3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4`. Receipt `rcpt_96199102f01d4963`, tx `310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf`, block 51,730,880. Console proof request tx `c8d77fd5aac79a5c0807a8d60d970aa5fd93af7a031657277fe75755448aa1bc`, block 51,730,891. CCDExplorer shows both as successful data registered. Still not done: the shop merchant is fixture seed, not a ZK proof; escrow remains `MockProtocolLevelLocks`; there is no LEI verification; the console has not completed `verifyWithNode` plus a VAA.

---

## Phase 3 — Receipts and checkout (code landed 2026-11-30)

### Checklist

- [x] `POST /receipts` (API key) hashes the buyer reference, stores the offer, and anchors a `CSTR` RegisterData payload when the anchor export is configured
- [x] `GET /receipts/:id` returns the receipt, merchant, badge and anchor status for a dispute
- [x] `POST /receipts/:id/checkout` records one payment through `MockProtocolLevelLocks` and attaches an x402 requirement
- [x] MCP tools `create_receipt` and `get_receipt` beside `verify_agent`
- [x] Reference seller at `/shop` shares the verify link, creates a receipt, and checks out
- [x] Receipt page `/receipts/:id`
- [x] Vitest for hash, pending anchor, suspended agent, single checkout, and the x402 network
- [x] Playwright: accept, pay, open the receipt, phone width
- [ ] A live RegisterData from this sandbox — gRPC port 20000 is still blocked here, so this environment did not submit it. The deployed service did: receipt `rcpt_96199102f01d4963`, tx `310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf` (Phase 4). Spike tx `08ea617b45ca8b19f1253386e465e65a1493713bf5d96449a94314e57859bdf1` is the earlier encoding check.

### Decisions added in Phase 3

- **D27 — A receipt is stored even when the anchor account is absent.** `anchorStatus` is `anchored` only when `anchor_tx_hash` is set. The page says the anchor is pending otherwise. The hashed document matches the Phase 0 spike: id, badge, offer, price, currency, terms hash, buyer-ref hash, createdAt. Payment is applied later and is not inside the anchored hash.
- **D28 — Buyer references are `sha256(salt:buyerRef)`.** The raw reference is not stored or returned. Salt is `BUYER_REF_HASH_SALT`.
- **D29 — Escrow is `MockProtocolLevelLocks`.** Protocol-Level Locks are not live. Checkout holds nothing on-chain. The payment reference is `mock-protocol-level-locks:<escrow id>` so it cannot be read as a real lock. A second checkout returns `already_paid`.
- **D30 — x402 settlement asset is USDR on testnet.** `@x402/concordium@2.30.0` (read 2026-11-30) exposes `CONCORDIUM_TESTNET_CAIP2` = `ccd:4221332d34e1694168c2a0c0b3fd0f27` and one default asset, `USDR`. `getDefaultAsset` throws for `EURQ`. Offers may still be priced in EURQ. The requirement's `network` is the testnet CAIP-2, `payTo` is the merchant wallet, and mainnet is never selected. This path does not submit a transfer.
- **D31 — The reference seller is a scripted dialogue.** `/shop` quotes the verify link and calls `create_receipt`. It does not call an LLM. `ANTHROPIC_API_KEY` stays unused so the demo runs without it. With `NEXT_PUBLIC_ALLOW_DEMO_WALLET=1` the browser sends `NEXT_PUBLIC_DEMO_API_KEY` straight to the trust service (Playwright). Otherwise the Next route `/api/receipts` attaches `SELLER_API_KEY`.
- **D32 — `create_receipt` requires the agent API key. `get_receipt` is public.** A suspended or revoked agent cannot create a receipt. The key is stored and compared as SHA-256.

---

## Phase 2 — Verify layer (code landed 2026-11-30)

### Checklist

- [x] `decideVerdict` fails closed for every reason in `VERDICT_REASONS`
- [x] `GET /verify/:badge` returns HTTP 200 and a verdict, including `NOT_VERIFIED`
- [x] Redis cache (badge + channel), short TTL; `registry_unavailable` is not cached
- [x] Public Verify page (`/verify/:badge`) with merchant, channels, scope line, and plain-language reasons
- [x] Embeddable widget with the presenting channel bound (`data-channel`), served at `/widget.js`
- [x] `POST /mcp` tool `verify_agent` (stateless JSON-RPC). `create_receipt` / `get_receipt` stay Phase 3
- [x] `POST /reports` opens a report and does not change agent standing
- [x] Vitest for every fail-closed reason; Playwright for the page, the mismatch copy, the widget, and a phone width
- [ ] Live Redis round-trip — not run here (no Docker). The cache adapter is the same client `/healthz` pings

### Decisions added in Phase 2

- **D17 — The public verdict is not the link-time inspection.** `inspectAgent` still checks that the connecting wallet owns the badge. `GET /verify` does not. The stored link is the association. Chain status `Revoked` is reason `revoked`. Countersign `agent.status` of `suspended` or `revoked` is reason `suspended`.
- **D18 — Unknown is `registry_unavailable`, including our own store.** A missing chain record is `not_found` and does not need Postgres. If the chain record exists and the standing store is unset or throws, the verdict is `NOT_VERIFIED` with `registry_unavailable`, not `not_linked` (we never looked). Card bytes are still hashed locally.
- **D19 — HTTP 200 for both verdicts.** Clients must not treat a 5xx as "maybe verified". Merchant and agent are included on a failed verdict when they were loaded, so a clone can be shown next to the channels the business actually registered. They are omitted when unknown.
- **D20 — Cache the decision, not the outage.** Key `verdict:v1:<badge>:<channel>`, TTL `VERDICT_CACHE_TTL_SECONDS` (default 30). A cache read or write failure does not fail the request. Values are re-parsed with `VerdictSchema`. `registry_unavailable` is not stored.
- **D21 — A channel check runs only when a channel is passed.** Omitted channel does not fail. An unknown channel name is `channel_mismatch`. The widget sends `data-channel` (the channel it is embedded on). `data-channels` remains the registered list, for the snippet the merchant copies.
- **D22 — Reports do not auto-suspend.** `POST /reports` inserts `status = open` against a linked agent. Unknown badge is 404. Griefing one report must not flip the verdict. Standing stays `agent.status`.
- **D23 — Our MCP is a small JSON-RPC endpoint, not the Concordium registry MCP and not the SDK.** `@modelcontextprotocol/sdk` 1.32.2 is the v1 maintenance line; the current SDK is split into `@modelcontextprotocol/server` and `@modelcontextprotocol/client` with a renamed Node transport. Fastify already owns HTTP, and Phase 2 has one tool. `POST /mcp` speaks JSON-RPC 2.0, protocol `2025-11-25`, JSON responses (not SSE). `GET /mcp` is 405. Notifications (no `id`) are 202. Unknown methods are `-32601`. Unknown tools are `isError`. `verify_agent` is public, like `GET /verify`. No bearer token.
- **D24 — CORS reflects the caller.** The widget runs on merchant origins we cannot list. `@fastify/cors` uses `origin: true`. Console writes still require the session bearer token.
- **D25 — `/widget.js` is a committed browser bundle.** `dist/` is gitignored, and `next dev` does not run the package build, so Playwright and deploys need the file in `apps/web/public/`. Source of truth is `packages/widget/src/embed.ts`. `pnpm --filter @countersign/widget build` (esbuild 0.28.2) rewrites the public file. A unit test fails if the shipped file drops the scope line. The bundle imports `@countersign/shared/reason-copy` and `@countersign/shared/scope` so it does not pull zod.
- **D26 — Card fetch refuses non-public hosts.** `fetchCardSha256` stays HTTPS, no redirects, size-capped. Before connecting it resolves the host and returns not-ok (so the verdict is `card_unavailable`) when the name is local or any address is loopback, private, link-local, CGNAT or IPv4-mapped private. The connection is still made by hostname, so a DNS change between the check and the fetch is possible; the check blocks the straightforward case.

`create_receipt` and `get_receipt` are not registered. x402 checkout is Phase 3.

---

## Phase 1 — Merchant onboarding (code landed 2026-11-30)

Status: **console and trust-service routes implemented.** A real wallet presentation has still not been verified on testnet (the spike left that for the first console run), and `CONCORDIUM_INTEGRATION=1` was not executed from this environment because gRPC port 20000 is blocked here (B1) and the anchor export is not on this machine.

### Confirmed package APIs (read 2026-11-30, versions unchanged from the pins above)

- `@concordium/wallet-connectors@0.9.0` — `BrowserWalletConnector.create(delegate)` then `connect()`. The generic `WalletConnection` interface still has no V1 proof method. `BrowserWalletConnector.client` is the Browser Wallet `WalletApi`, and `requestVerifiablePresentationV1(request)` is on helpers **3.3.0** (added in 3.2.0). The connector's own dependency is `browser-wallet-api-helpers@3.3.0-alpha.0`, which has the same method. npm `latest` is now 0.10.0; we stayed on the pin.
- `@concordium/verification-web-ui@0.2.1` — `new ConcordiumVerificationWebUI({ network: 'testnet', projectId, metadata })`, `renderUIModals()`, `sendPresentationRequest(request, topic)`. Events are `window` `CustomEvent`s named **`verification-web-ui-event`** with `detail: { type, data }` (`session_approved`, `presentation_received`, `error`). The README's event name (`@concordium/verification-web-ui-event`) and the d.ts example (`concordium-verification-event`) do not match the published bundle. `sendPresentationRequest` is typed as `{ challenge, credentialSubject }` but the implementation spreads that object into WalletConnect params for `request_verifiable_presentation_v1` and falls back to the v0 method. The console passes the anchored `ConcordiumVerificationRequestV1` JSON, which is what the wallet needs. The package's own `engines` field says Node `>=24`; we load it only in the browser (Next on Node 22).
- `@concordium/browser-wallet-api-helpers@3.3.0` — `requestVerifiablePresentationV1(request): Promise<VerifiablePresentationV1>`.

WalletConnect is a separate session from the Browser Wallet connector, owned by verification-web-ui, so we do not also construct `WalletConnectConnector` (that would open a second sign client). Browser Wallet connect and its proof call go through wallet-connectors.

### Decisions added in Phase 1

- **D12 — Account ownership includes aliases.** `AccountAddress.equals` does not treat aliases as the same account. Linking uses `AccountAddress.isAlias`, which compares the 29-byte account id.
- **D13 — Registry source is explicit.** `REGISTRY_SOURCE=chain` (default) reads CIS-8004 over gRPC. `REGISTRY_SOURCE=hosted` is the dev-only fallback for machines that cannot reach port 20000. A chain failure does not silently switch to the hosted service. Both paths fail closed, and the card hash is always computed by us from the card bytes, not taken from the hosted `hash_matches_on_chain` flag.
- **D14 — Nothing from the presentation is stored except an allow-listed country code.** `proof-verify` keeps `countryOfResidence` when it is an ISO alpha-2 code. The presentation JSON, the audit-record body and the raw API key are not written. Session tokens and API keys are stored as SHA-256. The token from `proof-verify` is the bearer for `POST /agents`.
- **D15 — `GET /healthz` is ready only when Postgres and Redis both answer.** Missing configuration is `unconfigured` and HTTP 503. The process still starts so the misconfiguration is visible.
- **D16 — Demo wallet is not a bypass.** `NEXT_PUBLIC_ALLOW_DEMO_WALLET=1` shows a button that fills a public testnet address so Playwright can walk the console. The trust service still runs `verifyWithNode` on whatever presentation it is given. The button is off unless the env var is set.

`receipt` is created with the Phase 1 migration and is not written yet. `report` is written by `POST /reports` (Phase 2). LEI verification is not implemented; onboarding always records `verification_method = individual`.

---

## Phase 0 — Spike (2026-11-11)

### Checklist

- [x] pnpm monorepo in the layout from `CLAUDE.md` (`apps/web`, `apps/trust-service`, `apps/seller-agent`, `packages/shared`, `packages/widget`, `infra/`, `docs/`)
- [x] Strict TS, ESLint (flat config, typescript-eslint strict), Prettier, Vitest projects
- [x] `infra/docker-compose.yml` (Postgres 16, Redis 7) and `.env.example`
- [x] Read current docs for web-sdk, verification-web-ui, Agent Registry, MCP service; pinned versions
- [x] Spike (a) read an agent from the Agent Registry — hosted path (sandbox) and **gRPC `CIS-8004.agentOf` path run on testnet from the user's Mac (2026-11-13)**; decoded status matched Concordium's hosted service
- [x] Spike (b) create a proof request — **anchored on testnet**: VRA tx `b14b05179eae32fcfb7ea49da24c15ce93fb2e1ac66dc7beefd0b72248f74ae4` (block 50760287), `verifyAnchor` ok
- [ ] Spike (b) verify a presentation (`verifyWithNode` + VAA) — needs a real wallet presentation; carried into Phase 1 (first console task)
- [x] Spike (c) anchor an audit record — **Trust Receipt anchored on testnet**: tx `08ea617b45ca8b19f1253386e465e65a1493713bf5d96449a94314e57859bdf1` (block 50760283), on-chain bytes decode to the same receipt hash
- [x] Testnet anchoring account created and exported by the user (2026-11-13)
- [x] Run (a)-gRPC, (b)-create, (c) on-chain from a machine that can reach the node (B1) — `pnpm spike`, all PASS, 2026-11-13
- [x] Both anchor txs independently confirmed on CCDScan (`REGISTER_DATA`, Success; data bytes identical to what the spikes printed)

### Pinned versions

| Package                                  | Version                     | Notes                                                                                                                              |
| ---------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `@concordium/web-sdk`                    | **12.0.2** (exact)          | `latest` tag on 2026-11-11. `13.0.0-alpha.2` exists — do not use.                                                                  |
| `@concordium/verification-web-ui`        | **0.2.1** (exact, Phase 1)  | Not yet installed in a workspace package.                                                                                          |
| `@concordium/wallet-connectors`          | **0.9.0** (exact, Phase 1)  | Browser Wallet + WalletConnect. Read its docs before use.                                                                          |
| `@concordium/browser-wallet-api-helpers` | **3.3.0** (exact, Phase 1)  |                                                                                                                                    |
| `@x402/concordium`                       | **2.30.0** (exact, Phase 3) | Concordium x402 package from the `coinbase/x402` repo.                                                                             |
| typescript                               | 6.0.3                       | Not 7.x: `typescript-eslint@8.72.2` requires `<6.1`. TS 6 defaults `types` to `[]`, so the base tsconfig sets `"types": ["node"]`. |
| eslint / @eslint/js                      | 10.14.0 / 10.0.1            | 9.x is marked deprecated on npm.                                                                                                   |
| next / react                             | 16.4.6 / 19.3.1             |                                                                                                                                    |
| fastify / zod / vitest                   | 5.12.8 / 4.6.7 / 5.1.0      |                                                                                                                                    |

### Concordium facts verified on 2026-11-11

| Fact                                | Value                                                                                                                                                                                                                                        | Source                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Testnet CIS-8004 Agent Registry     | `<12802,0>`                                                                                                                                                                                                                                  | hosted MCP `contract_info {network:"testnet"}`                                 |
| Testnet CIS-8 External Key Registry | `<12801,0>`                                                                                                                                                                                                                                  | same                                                                           |
| Mainnet registries (reference only) | CIS-8004 `<10082,0>`, CIS-8 `<10081,0>`                                                                                                                                                                                                      | docs: technical-reference/agent-registry                                       |
| On-chain contract name              | `CIS-8004` (receive names `CIS-8004.<entrypoint>`)                                                                                                                                                                                           | CCDScan `contract.snapshot.contractName`                                       |
| Module refs seen                    | `142462ff…a5c6` (MCP `contract_info`, deployed 2026-10-06) and `e69e11fe…3c8e` (CCDScan snapshot, 2026-05-27)                                                                                                                                | The registry has been upgraded; decode with the live instance's schema.        |
| View entrypoint                     | `agentOf(TokenIdU64) → Option<AgentView>` with `owner_account, status{Active,Revoked}, agent_uri?, metadata_hash?([u8;32]), registered_at, revoked_at?, revocation_reason?, agent_wallet?, external_reference?, on_chain_metadata, token_id` | module display schema via CCDScan GraphQL `moduleReferenceEvent.displaySchema` |
| Badge                               | CIS-2 token address of the agent NFT, Base58Check (`tokenAddressToBase58`); token ids are `TokenIdU64` (8 bytes LE)                                                                                                                          | docs: concordium-badge                                                         |
| Testnet CAIP-2 chain id             | `ccd:4221332d34e1694168c2a0c0b3fd0f27`                                                                                                                                                                                                       | hosted `/v1/check-badge` response                                              |
| Testnet identity providers          | **0** Concordium testnet IP, **3** Digital Trust Solutions TestNet, **5** Dataspike                                                                                                                                                          | wallet-proxy `GET /v1/ip_info`                                                 |
| Testnet agents                      | 949 active, 166 revoked                                                                                                                                                                                                                      | hosted MCP `list_agents`                                                       |
| gRPC endpoint                       | `grpc.testnet.concordium.com:20000` (TLS)                                                                                                                                                                                                    | hosted MCP `network_status`; verifier-service compose file in docs             |
| Testnet CCD                         | Browser Wallet → account → Activity → **Request CCD** (20,000 CCD, once per account with no incoming txs)                                                                                                                                    | docs: tutorials/plt/request-ccd                                                |
| RegisterData limit                  | 256 bytes                                                                                                                                                                                                                                    | protocol                                                                       |
| Anchor cost                         | ~€0.02 per VRA/VAA (paid in CCD, euro-pegged)                                                                                                                                                                                                | docs: verify-and-access                                                        |

**Testnet fixtures** (registry `<12802,0>`) for tests and the demo:

| Token            | Badge                          | Case                                                             |
| ---------------- | ------------------------------ | ---------------------------------------------------------------- |
| 1000             | `JyP9YGLfHqYxwH3ktm562`        | Active, card hash matches (default spike badge since 2026-11-13) |
| 900              | `JyP9WNtW9Fg9xoHfAjzm4`        | Active, card hash matches                                        |
| 1112, 1111, 1100 | `JyP9VYjZYJcQebdQ7ypD5` (1112) | **Revoked by their owner between 11-11 and 11-13**; card now 404 |
| 0                | `JyP9TtQC3HCNrTYR3sc2T`        | Active, card URL 404 → **card hash mismatch**                    |
| 1050             | —                              | Active, card 404 → mismatch                                      |
| 15               | `JyP9UApR1fgJJL79x1xQT`        | **Revoked**                                                      |
| 999999           | `JyP9V5dupAgxNyUmSS4CG`        | **Not found**                                                    |

**Fixture drift:** third-party testnet agents change under us (1112 was revoked two days after it was picked). Tests never depend on live fixtures; the demo will use Countersign's own agent registered by the merchant persona account.

### Exact working calls

**(a) Read an agent — hosted path (executed against testnet)**

```bash
curl -s https://agent-registry-mcp.concordium.com/v1/check-badge/JyP9VYjZYJcQebdQ7ypD5
curl -s https://agent-registry-mcp.concordium.com/mcp -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"agent_of","arguments":{"token_id":"1112","network":"testnet"}}}'
```

`check-badge` returns `checks.{on_chain_agent_found,status_active,has_agent_uri,card_fetched,hash_matches_on_chain,badge_present,badge_well_formed}`. `agent_of` returns `null` for an unknown token. In code: `HostedRegistryClient` (`apps/trust-service/src/concordium/hosted-registry.ts`).

**(a) Read an agent — direct chain path (typechecked; not executed here, see B1)** — `readAgentOnChain` in `apps/trust-service/src/concordium/registry.ts`:

```ts
const info = await client.getInstanceInfo(ContractAddress.create(12802, 0));
const schema = await getEmbeddedModuleSchema(await client.getModuleSource(info.sourceModule));
const res = await client.invokeContract({
  contract,
  method: ReceiveName.fromString('CIS-8004.agentOf'),
  parameter: Parameter.fromBuffer(/* 0x08 ‖ u64 LE token id */),
});
const decoded = deserializeReceiveReturnValue(
  ReturnValue.toBuffer(res.returnValue),
  schema.buffer,
  ContractName.fromString('CIS-8004'),
  EntrypointName.fromString('agentOf'),
);
// then fetch agent_uri, SHA-256 the raw bytes, compare with metadata_hash
```

**(b) Proof request** — `apps/trust-service/src/concordium/proof.ts` + `scripts/spike/proof.ts`:

```ts
const claims = VerificationRequestV1.claimsBuilder()
  .addAccountOrIdentityClaims(
    [0, 3, 5].map((i) => new IdentityProviderDID('Testnet', i)),
    (b) => {
      b.addMinimumAge(18);
      b.revealAttribute('countryOfResidence');
    },
  )
  .getClaims();
const context = VerificationRequestV1.createSimpleContext(
  nonce32,
  connectionId,
  resourceId,
  contextString,
);
// offline (executed): VerificationRequestV1.createAnchor / computeAnchorHash → 110-byte CCDVRA anchor
// online (written):
const request = await VerificationRequestV1.createAndAnchor(
  client,
  { sender, signer },
  { given, requested },
  claims,
  publicInfo,
);
await client.waitForTransactionFinalization(request.transactionRef);
await VerificationRequestV1.verifyAnchor(request, client);
// after the wallet returns a presentation:
const result = await VerifiablePresentationV1.verifyWithNode(
  VerifiablePresentationV1.fromJSON(json),
  client,
  'Testnet',
);
const audit = await VerificationAuditRecordV1.createAndAnchor(
  id,
  request,
  presentation,
  client,
  { metadata: { sender, signer }, info },
  { network: 'Testnet' },
);
await VerificationAuditRecordV1.verifyAnchor(
  audit.result.record,
  audit.result.anchorTransactionRef,
  client,
);
```

**(c) Anchor a Trust Receipt** — `apps/trust-service/src/concordium/anchor.ts` + `scripts/spike/anchor.ts`:

```ts
const hash = sha256(canonicalJson(receipt)); // 32 bytes
const bytes = cborEncode({ type: 'CSTR', version: 1, hash, public: { rid } }); // 93 bytes in the spike
const tx = {
  type: AccountTransactionType.RegisterData,
  header: { sender, nonce, expiry: TransactionExpiry.futureMinutes(60) },
  payload: { data: new DataBlob(bytes) },
};
await client.sendAccountTransaction(tx, await signTransaction(tx, signer));
// read back: outcome.summary.transactionType === 'registerData' → summary.dataRegistered.data (hex)
```

Signer: `buildAccountSigner(parseWallet(<Browser Wallet .export>))`; the loader refuses non-testnet exports.

### Decisions and deviations from `CLAUDE.md`

- **D1 — "Concordium MCP server" is the Agent Registry MCP service.** Hosted at `https://agent-registry-mcp.concordium.com/mcp` (40 tools, plus REST twins). It holds no keys and returns sign-ready payloads. Countersign's own MCP server (`verify_agent`, `create_receipt`, `get_receipt`) is separate. We use the hosted service for dev and as a cross-check; **the verdict reads the chain directly**, because the badge spec calls a hosted resolver "a convenience, not an authority".
- **D2 — Proofs verified in-process with web-sdk V1, not the Dockerised `credential-verification-service`.** Concordium's verify-and-access docs recommend the Docker service; `CLAUDE.md` names the web-sdk APIs. All of `VerificationRequestV1.createAndAnchor`, `VerifiablePresentationV1.verifyWithNode` and `VerificationAuditRecordV1.createAndAnchor` exist in 12.0.2, so we keep one trust service. If `verifyWithNode` misbehaves on testnet, the Docker service is the fallback.
- **D3 — Testnet issuers are IdPs 0, 3, 5.** The docs tutorial hard-codes 0–3; 1 and 2 do not exist on testnet.
- **D4 — Decode registry views with the live instance's embedded schema**, cached per module ref. The contract has been upgraded and the two sources disagree on the current module.
- **D5 — Trust Receipts use RegisterData with a `CSTR` CBOR anchor.** The web-sdk audit-record helpers only work on a (request, presentation) pair, so they apply to merchant verification (the VAA), not receipts. The receipt anchor copies the SDK's CCDVRA/CCDVAA shape and submission code. The SDK itself still uses the `AccountTransaction` + `signTransaction` path internally, although `accountTransactions` handlers are marked deprecated in favour of `Transaction.registerData`. We mirror the SDK and will revisit on the next SDK bump.
- **D6 — Bug found: never pass a Node `Buffer` to web-sdk `cborEncode`.** It serialises it as `{type:'Buffer',data:[…]}`. `sha256()` returns a plain `Uint8Array` and the encoder copies defensively. There is a test for this.
- **D7 — More verdict reasons than the brief lists**: `invalid_badge`, `untrusted_registry`, `card_unavailable` and `not_linked` were added next to the brief's six. All of them still mean `NOT_VERIFIED` (fail closed).
- **D8 — Internal packages ship TypeScript source** (`exports: ./src/index.ts`), and relative imports use explicit `.ts` extensions (`allowImportingTsExtensions`; tsc never emits). Next/Turbopack (`transpilePackages`) does not map NodeNext-style `./x.js` specifiers to `.ts` source, whereas `.ts` specifiers work in Turbopack, tsx, Vitest and Node type-stripping alike. Production bundling of the trust service is a Phase 4 task.
- **D9 — Badge-extension conformance is reported, not gating (open).** Concordium's `check-badge` says `badge_valid:false` when a card lacks the `…/concordium-badge/v1` extension, even if the hash matches (token 1112). The brief's verdict does not require it. Cards that Countersign generates will include it.

- **D10 — web-sdk's schema decoder returns numbers as BigInt.** `deserializeReceiveReturnValue` / `deserializeTypeValue` parse with json-bigint, so a `[u8; 32]` (the registry's `metadata_hash`) arrives as an array of BigInt, while `ByteArray` arrives as a hex string. Found on the first real gRPC run (2026-11-13); `bytesToHex` now accepts both, and a regression test decodes through the real SDK.
- **D11 — Relative paths in `.env` resolve from the repo root.** pnpm runs package scripts with the package directory as cwd, so `./secrets/…` used to point into `apps/trust-service/`. `loadConfig` now resolves against the nearest `pnpm-workspace.yaml`.

### Environment blockers

- **B1 — This cloud sandbox cannot reach the Concordium node over gRPC.** Its egress proxy carries only HTTPS on 443, not gRPC/HTTP2 or port 20000. Every gRPC call here fails with `UNAVAILABLE / ECONNRESET`. **Confirmed working from the user's Mac (2026-11-13):** the spike connected to `grpc.testnet.concordium.com:20000`, read finalized block 50760060 and decoded `CIS-8004.agentOf`. HTTPS services work: docs, the hosted registry, the indexer, the CCDScan API and wallet-proxy. **Effect:** the direct-chain read, anchoring and `verifyWithNode` are typechecked but have not run. Run them from a laptop, or from the deployed trust-service container.
- **B2 — Anchoring needs a funded testnet account.** That means a Browser Wallet account with testnet CCD and its key exported as `.export`. Only the user can create it.
- **B3 — Sandbox-only:** Node's built-in `fetch` ignores `HTTPS_PROXY` unless `NODE_USE_ENV_PROXY=1`. Not needed on a normal machine.

### How to run the spikes

```bash
pnpm install
cp .env.example .env            # set ANCHOR_WALLET_EXPORT_PATH for on-chain steps
pnpm spike                      # runs all three below in order + prints a PASS/FAIL summary
pnpm spike:registry             # default badge JyP9VYjZYJcQebdQ7ypD5; also try 0, 15, 999999
pnpm spike:registry 1000 --via grpc
pnpm spike:proof create         # then: pnpm spike:proof verify --presentation <file>
pnpm spike:anchor               # --dry-run to skip submission
```

---

## Phase 1 checklist

Goal: a merchant connects a wallet, proves identity with a ZK proof, links a registered agent and gets a verify link, a widget snippet and an API key. The code path is in place. The live testnet walk still needs the prerequisites below.

**Prerequisites (user)**

- [x] Anchoring service account `.export` (B2), funded with Request CCD — `3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4`
- [ ] Reown (WalletConnect) project id — until then the Phone button stays disabled; Browser Wallet does not need it
- [ ] A merchant persona wallet with a testnet identity (Browser Wallet or Concordium ID app) to produce real proofs
- [ ] A place where gRPC works for integration runs (B1): a laptop, or an early container deploy

**Trust service**

- [x] Drizzle schema + migration `apps/trust-service/src/db/sql/001_init.sql`: `merchant`, `agent`, `receipt`, `report`, `verification_session`, `api_key` (hashed). Apply with `pnpm db:migrate`
- [x] Postgres + Redis wiring, `/healthz` checks both
- [x] `RegistrySource`: `chain` (gRPC, default) and `hosted` (dev-only, `REGISTRY_SOURCE=hosted`), both fail closed
- [x] `POST /merchants/proof-request`: claims → `createAndAnchor` → store session → return request JSON
- [x] `POST /merchants/proof-verify`: nonce binding → `verifyWithNode` → `VerificationAuditRecordV1.createAndAnchor` → store country only + audit tx → upsert merchant → one-time session token
- [x] `POST /agents`: bearer token → parse badge → registry checks (active, card hash, owner alias-aware) → channels → verify link, widget snippet, API key once
- [x] `GET /registry/agents?badge=&wallet=` for the console's live checks (not the public verdict; that is Phase 2)
- [x] Unit tests: proof outcome mapping, disclosed-attribute allow-list, `/agents` ownership/status/hash rules (mocked registry)

**Web (Merchant Console)**

- [x] Read the 0.9.0 / 0.2.1 / 3.3.0 types and the published bundles; notes above
- [x] `/console`: Browser Wallet (wallet-connectors) + WalletConnect (verification-web-ui). Demo account only when `NEXT_PUBLIC_ALLOW_DEMO_WALLET=1`
- [x] `/console/verify`: anchor via the trust service, then `requestVerifiablePresentationV1` or `sendPresentationRequest`
- [x] `/console/agents/new`: badge, channels (web, WhatsApp, Instagram, email, domain), live registry checks
- [x] `/console/done`: verify link, widget snippet, API key (dismissable)
- [x] Playwright smoke (`pnpm test:e2e`) against a mocked trust service, including a rejected proof and a 390px width

**Integration**

- [x] Test file `onboarding/crypto.integration.test.ts` runs only when `CONCORDIUM_INTEGRATION=1` (anchors a proof request, checks `verifyAnchor` via `createAndAnchor`)
- [ ] That test has not been executed on a machine that can reach testnet gRPC. Run it from the laptop that ran the Phase 0 spikes and paste the tx hash here
- [ ] Re-run spikes (a)-gRPC, (b) verify-with-a-real-presentation, (c) on-chain and paste any new tx hashes here
- [x] Commit at the end of the phase (the 22 Nov checkpoint date had already passed)
