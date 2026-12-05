# Demo script

Public testnet demo: [https://countersign-web.fly.dev](https://countersign-web.fly.dev).
Trust API: `https://countersign-trust.fly.dev`. The five beats from `CLAUDE.md`:

1. **Merchant console.** Open [the console](https://countersign-web.fly.dev/console). A Browser Wallet on testnet can connect. Proof requests stay unavailable until the anchor export is mounted on the trust service (`anchor_unconfigured`). The reference seller is already linked, so the later beats do not wait on that.
2. **Buyer checks the agent.** Open [the shop](https://countersign-web.fly.dev/shop). The stall names the verify link. Open it. The verdict is `VERIFIED` for Bob, channel `web`, badge `JyP9YGLfHqYxwH3ktm562`.
3. **Clone.** Open the [same badge on WhatsApp](https://countersign-web.fly.dev/verify/JyP9YGLfHqYxwH3ktm562?channel=whatsapp). The verdict is `NOT_VERIFIED` with `channel_mismatch`. The page still shows the channels the business registered.
4. **Buyer agent.** `POST https://countersign-trust.fly.dev/mcp` with the `verify_agent` tool and that badge. The tool result is `VERIFIED`. No API key.
5. **Receipt.** In the shop, accept the linen offer and pay with the mock escrow. The receipt page shows the offer, Bob, a pending anchor, and a `mock-protocol-level-locks:` payment reference. x402 asks for testnet USDR. Nothing is transferred.

The seller API key stays on the web app. The shop's `/api/receipts` route attaches it. Testnet fixtures for other `NOT_VERIFIED` cases are listed in `docs/DECISIONS.md`.
