# Demo script

Public testnet demo: [https://countersign-web.fly.dev](https://countersign-web.fly.dev).
Trust API: `https://countersign-trust.fly.dev`. The five beats from `CLAUDE.md`:

1. **Merchant console.** Open [the console](https://countersign-web.fly.dev/console). A Browser Wallet on testnet can connect. Proof requests anchor from testnet account `3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4`. One request is RegisterData [`c8d77fd5aac79a5c0807a8d60d970aa5fd93af7a031657277fe75755448aa1bc`](https://ccdexplorer.io/testnet/transaction/c8d77fd5aac79a5c0807a8d60d970aa5fd93af7a031657277fe75755448aa1bc) (block 51,730,891). The reference seller is already linked as seed data, not a ZK proof, so the later beats do not wait on a wallet presentation. A full presentation (`verifyWithNode` and a VAA) has not been completed from the console.
2. **Buyer checks the agent.** Open [the shop](https://countersign-web.fly.dev/shop). The stall names the verify link. Open it. The verdict is `VERIFIED` for Bob, channel `web`, badge `JyP9YGLfHqYxwH3ktm562`.
3. **Clone.** Open the [same badge on WhatsApp](https://countersign-web.fly.dev/verify/JyP9YGLfHqYxwH3ktm562?channel=whatsapp). The verdict is `NOT_VERIFIED` with `channel_mismatch`. The page still shows the channels the business registered.
4. **Buyer agent.** `POST https://countersign-trust.fly.dev/mcp` with the `verify_agent` tool and that badge. The tool result is `VERIFIED`. No API key.
5. **Receipt.** In the shop, accept the linen offer. The trust service anchors a RegisterData before it stores the receipt. The live example is [rcpt_96199102f01d4963](https://countersign-web.fly.dev/receipts/rcpt_96199102f01d4963): tx [`310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf`](https://ccdexplorer.io/testnet/transaction/310520aa112e78c8d82a1078f4b5cace643f6c13a2e8846ddfa530c3c6dc15cf), block 51,730,880, status `anchored`. Paying afterwards uses `MockProtocolLevelLocks` and adds a `mock-protocol-level-locks:` reference. x402 asks for testnet USDR. Nothing is transferred. There is no LEI path.

The seller API key stays on the web app. The shop's `/api/receipts` route attaches it. Testnet fixtures for other `NOT_VERIFIED` cases are listed in `docs/DECISIONS.md`.
