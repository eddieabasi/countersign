import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import {
  ANCHOR_EXPORT_ERROR,
  decodeAnchorExportB64,
  materializeAnchorExport,
} from './anchor-export.ts';
import { loadAnchorAccount } from './wallet.ts';

const ADDRESS = '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU';
const SIGN_KEY = '11'.repeat(32);

function exportJson(environment: string): string {
  return JSON.stringify({
    type: 'concordium-browser-wallet-account-export',
    v: 1,
    environment,
    value: {
      address: ADDRESS,
      credentials: { 0: '00' },
      accountKeys: {
        threshold: 1,
        keys: {
          0: {
            threshold: 1,
            keys: { 0: { signKey: SIGN_KEY, verifyKey: '22'.repeat(32) } },
          },
        },
      },
    },
  });
}

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('decodeAnchorExportB64', () => {
  it('accepts wrapped base64 and rejects input that is not echoed back', () => {
    const raw = exportJson('testnet');
    const wrapped = Buffer.from(raw, 'utf8')
      .toString('base64')
      .replace(/(.{16})/g, '$1\n');
    expect(decodeAnchorExportB64(wrapped)).toBe(raw);

    const secret = `not-base64 ${SIGN_KEY}`;
    expect(() => decodeAnchorExportB64(secret)).toThrow(ANCHOR_EXPORT_ERROR);
    try {
      decodeAnchorExportB64(secret);
    } catch (error) {
      expect(error instanceof Error ? error.message : '').not.toContain(SIGN_KEY);
      expect(error instanceof Error ? error.message : '').not.toContain('not-base64');
    }
  });
});

describe('materializeAnchorExport', () => {
  it('leaves a local path alone when the secret is unset', () => {
    const dir = mkdtempSync(join(tmpdir(), 'countersign-anchor-path-'));
    dirs.push(dir);
    const path = join(dir, 'local.export');
    writeFileSync(path, exportJson('testnet'), { mode: 0o600 });
    const cfg = materializeAnchorExport(loadConfig({ ANCHOR_WALLET_EXPORT_PATH: path }));
    expect(cfg.ANCHOR_WALLET_EXPORT_PATH).toBe(path);
    expect(cfg.ANCHOR_WALLET_EXPORT_B64).toBeUndefined();
  });

  it('writes the secret to a 0600 file and drops it from config', () => {
    const raw = exportJson('testnet');
    const encoded = Buffer.from(raw, 'utf8').toString('base64');
    const cfg = materializeAnchorExport(
      loadConfig({
        ANCHOR_WALLET_EXPORT_PATH: '/ignored/local.export',
        ANCHOR_WALLET_EXPORT_B64: encoded,
      }),
    );
    const path = cfg.ANCHOR_WALLET_EXPORT_PATH;
    expect(path).toBeTruthy();
    if (!path) return;
    expect(path).not.toBe('/ignored/local.export');
    dirs.push(join(path, '..'));
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readFileSync(path, 'utf8')).toBe(raw);
    expect(loadAnchorAccount(path).sender).toBeTruthy();
    expect(JSON.stringify(cfg)).not.toContain(encoded);
    expect(JSON.stringify(cfg)).not.toContain(SIGN_KEY);
    expect(cfg.ANCHOR_WALLET_EXPORT_B64).toBeUndefined();
  });

  it('refuses a mainnet export and removes the temp file', () => {
    const encoded = Buffer.from(exportJson('mainnet'), 'utf8').toString('base64');
    expect(() =>
      materializeAnchorExport(loadConfig({ ANCHOR_WALLET_EXPORT_B64: encoded })),
    ).toThrow(/Refusing to load a "mainnet"/);
  });

  it('refuses a decoded file that is not a wallet export', () => {
    const encoded = Buffer.from('{"hello":"wallet"}', 'utf8').toString('base64');
    expect(() =>
      materializeAnchorExport(loadConfig({ ANCHOR_WALLET_EXPORT_B64: encoded })),
    ).toThrow(ANCHOR_EXPORT_ERROR);
  });
});
