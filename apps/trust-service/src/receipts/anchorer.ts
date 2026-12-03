import { TransactionHash } from '@concordium/web-sdk';
import { registerData } from '../concordium/anchor.ts';
import { createGrpcClient } from '../concordium/grpc.ts';
import { loadAnchorAccount } from '../concordium/wallet.ts';
import type { Config } from '../config.ts';

export type ReceiptAnchorer = {
  anchor(bytes: Uint8Array): Promise<string>;
};

/** Real RegisterData submitter. Null when the anchor export is not configured. */
export function createReceiptAnchorer(cfg: Config): ReceiptAnchorer | null {
  if (!cfg.ANCHOR_WALLET_EXPORT_PATH) return null;
  const path = cfg.ANCHOR_WALLET_EXPORT_PATH;
  return {
    async anchor(bytes) {
      const account = loadAnchorAccount(path);
      const client = createGrpcClient(cfg, 60_000);
      const ref = await registerData(client, account, bytes);
      await client.waitForTransactionFinalization(ref);
      return TransactionHash.toHexString(ref);
    },
  };
}
