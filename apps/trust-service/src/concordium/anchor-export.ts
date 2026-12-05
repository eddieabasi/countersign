import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Config } from '../config.ts';
import { loadAnchorAccount } from './wallet.ts';

export const ANCHOR_EXPORT_ERROR = 'ANCHOR_WALLET_EXPORT_B64 is not a base64 testnet wallet export';

/** Decode a Browser Wallet export. The error never includes the input. */
export function decodeAnchorExportB64(value: string): string {
  const compact = value.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    throw new Error(ANCHOR_EXPORT_ERROR);
  }
  const bytes = Buffer.from(compact, 'base64');
  if (bytes.length === 0) throw new Error(ANCHOR_EXPORT_ERROR);
  const canonical = bytes.toString('base64').replace(/=+$/, '');
  if (canonical !== compact.replace(/=+$/, '')) throw new Error(ANCHOR_EXPORT_ERROR);
  return bytes.toString('utf8');
}

/**
 * When `ANCHOR_WALLET_EXPORT_B64` is set, write it to a 0600 temp file and point
 * `ANCHOR_WALLET_EXPORT_PATH` at that file. The base64 value is dropped from the
 * returned config. A local path is left unchanged when the secret is unset.
 */
export function materializeAnchorExport(cfg: Config): Config {
  const encoded = cfg.ANCHOR_WALLET_EXPORT_B64;
  if (!encoded) return cfg;

  const text = decodeAnchorExportB64(encoded);
  const dir = mkdtempSync(join(tmpdir(), 'countersign-anchor-'));
  const path = join(dir, 'anchor-account.export');
  try {
    writeFileSync(path, text, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    chmodSync(path, 0o600);
    loadAnchorAccount(path);
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    if (error instanceof Error && error.message.startsWith('Refusing to load a "')) {
      throw new Error(error.message, { cause: error });
    }
    throw new Error(ANCHOR_EXPORT_ERROR, { cause: error });
  }

  const next: Config = { ...cfg, ANCHOR_WALLET_EXPORT_PATH: path };
  delete next.ANCHOR_WALLET_EXPORT_B64;
  return next;
}
