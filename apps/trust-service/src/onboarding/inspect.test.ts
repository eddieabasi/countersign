import { describe, expect, it } from 'vitest';
import { AGENT_REGISTRY } from '@countersign/shared';
import type { AgentRecord } from '../concordium/registry.ts';
import { RegistryReadError } from '../concordium/registry.ts';
import type { RegistrySource } from '../registry/source.ts';
import { inspectAgent } from './inspect.ts';

const TRUSTED = AGENT_REGISTRY.testnet.cis8004;
const BADGE = 'JyP9YGLfHqYxwH3ktm562';
const OWNER = '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU';
const OTHER = '3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4';
const HASH = 'ab'.repeat(32);

function record(over: Partial<AgentRecord> = {}): AgentRecord {
  return {
    tokenId: 1000n,
    owner: OWNER,
    status: 'Active',
    agentUri: 'https://cards.example/agent.json',
    metadataHashHex: HASH,
    ...over,
  };
}

function source(read: RegistrySource['readAgent']): RegistrySource {
  return { readAgent: read };
}

const matchingCard = () =>
  Promise.resolve({ ok: true as const, httpStatus: 200, sha256Hex: HASH, bytes: new Uint8Array() });

describe('inspectAgent', () => {
  it('accepts an active agent whose card hash matches and whose owner is the merchant', async () => {
    const result = await inspectAgent({
      badgeInput: BADGE,
      trusted: TRUSTED,
      merchantWallet: OWNER,
      registry: source(async () => record()),
      fetchCard: matchingCard,
    });
    expect(result.readyToLink).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.badge).toBe(BADGE);
  });

  it('rejects a badge that does not parse', async () => {
    const result = await inspectAgent({
      badgeInput: 'not-a-badge',
      trusted: TRUSTED,
      registry: source(async () => record()),
      fetchCard: matchingCard,
    });
    expect(result).toMatchObject({
      reasons: ['invalid_badge'],
      httpStatus: 400,
      readyToLink: false,
    });
  });

  it('rejects a badge from a different registry', async () => {
    const result = await inspectAgent({
      badgeInput: BADGE,
      trusted: AGENT_REGISTRY.mainnet.cis8004,
      registry: source(async () => record()),
      fetchCard: matchingCard,
    });
    expect(result.reasons).toEqual(['untrusted_registry']);
    expect(result.httpStatus).toBe(400);
  });

  it('fails closed when the registry read throws', async () => {
    const result = await inspectAgent({
      badgeInput: BADGE,
      trusted: TRUSTED,
      registry: source(async () => {
        throw new RegistryReadError('grpc down');
      }),
      fetchCard: matchingCard,
    });
    expect(result).toMatchObject({ reasons: ['registry_unavailable'], httpStatus: 503 });
  });

  it('reports not_found, revoked, owner mismatch, missing card and hash mismatch', async () => {
    const cases: {
      name: string;
      rec: AgentRecord | null;
      wallet?: string;
      cardOk?: boolean;
      reason: string;
      status: number;
    }[] = [
      { name: 'missing', rec: null, reason: 'not_found', status: 404 },
      {
        name: 'revoked',
        rec: record({ status: 'Revoked' }),
        wallet: OWNER,
        reason: 'revoked',
        status: 409,
      },
      { name: 'owner', rec: record(), wallet: OTHER, reason: 'owner_mismatch', status: 403 },
      {
        name: 'no uri',
        rec: record({ agentUri: undefined }),
        wallet: OWNER,
        reason: 'card_unavailable',
        status: 409,
      },
      {
        name: 'no hash',
        rec: record({ metadataHashHex: undefined }),
        wallet: OWNER,
        reason: 'card_hash_mismatch',
        status: 409,
      },
    ];
    for (const c of cases) {
      const result = await inspectAgent({
        badgeInput: BADGE,
        trusted: TRUSTED,
        ...(c.wallet ? { merchantWallet: c.wallet } : {}),
        registry: source(async () => c.rec),
        fetchCard: matchingCard,
      });
      expect(result.reasons[0], c.name).toBe(c.reason);
      expect(result.httpStatus, c.name).toBe(c.status);
      expect(result.readyToLink, c.name).toBe(false);
    }
  });

  it('reports card_unavailable when the fetch fails and card_hash_mismatch when the bytes differ', async () => {
    const unavailable = await inspectAgent({
      badgeInput: BADGE,
      trusted: TRUSTED,
      merchantWallet: OWNER,
      registry: source(async () => record()),
      fetchCard: () => Promise.resolve({ ok: false, error: 'HTTP 404' }),
    });
    expect(unavailable.reasons).toEqual(['card_unavailable']);

    const mismatch = await inspectAgent({
      badgeInput: BADGE,
      trusted: TRUSTED,
      merchantWallet: OWNER,
      registry: source(async () => record()),
      fetchCard: () =>
        Promise.resolve({
          ok: true,
          httpStatus: 200,
          sha256Hex: 'ff'.repeat(32),
          bytes: new Uint8Array(),
        }),
    });
    expect(mismatch.reasons).toEqual(['card_hash_mismatch']);
  });
});
