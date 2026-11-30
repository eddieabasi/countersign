import { describe, expect, it, vi } from 'vitest';
import { AGENT_REGISTRY, VERDICT_SCOPE } from '@countersign/shared';
import type { CardFetchResult } from '../concordium/card.ts';
import type { AgentRecord } from '../concordium/registry.ts';
import { RegistryReadError } from '../concordium/registry.ts';
import { MemoryStore } from '../db/memory.ts';
import type { AgentRow, MerchantRow } from '../db/types.ts';
import { cachedVerdict, decideVerdict, type VerdictCache } from './verdict.ts';

const TRUSTED = AGENT_REGISTRY.testnet.cis8004;
const BADGE = 'JyP9YGLfHqYxwH3ktm562';
const HASH = 'ab'.repeat(32);
const NOW = new Date('2026-11-30T12:00:00.000Z');

function chain(over: Partial<AgentRecord> = {}): AgentRecord {
  return {
    tokenId: 1000n,
    owner: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
    status: 'Active',
    agentUri: 'https://cards.example/a.json',
    metadataHashHex: HASH,
    ...over,
  };
}

function cardOk() {
  return Promise.resolve({
    ok: true as const,
    httpStatus: 200,
    sha256Hex: HASH,
    bytes: new Uint8Array(),
  });
}

function seed(store: MemoryStore, over: Partial<AgentRow> = {}) {
  const merchant: MerchantRow = {
    id: 'merchant-1',
    displayName: 'Ada Stall',
    walletAccount: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
    verificationMethod: 'individual',
    disclosedAttributes: { countryOfResidence: 'NG' },
    verifiedAt: new Date('2026-11-20T08:00:00.000Z'),
    auditRecordRef: 'cc'.repeat(32),
    createdAt: new Date('2026-11-20T08:00:00.000Z'),
  };
  store.merchants.set(merchant.id, merchant);
  const agent: AgentRow = {
    id: 'agent-1',
    merchantId: merchant.id,
    badgeId: BADGE,
    agentCardUri: 'https://cards.example/a.json',
    channels: ['web'],
    status: 'active',
    createdAt: new Date('2026-11-21T09:00:00.000Z'),
    ...over,
  };
  store.agents.set(agent.id, agent);
}

function decide(
  store: StoreLike,
  read: () => Promise<AgentRecord | null>,
  fetchCard: () => Promise<CardFetchResult> = cardOk,
  channel?: string,
) {
  return decideVerdict({
    badgeInput: BADGE,
    ...(channel ? { channel } : {}),
    trusted: TRUSTED,
    registry: { readAgent: read },
    store,
    fetchCard,
    now: NOW,
  });
}

type StoreLike = MemoryStore | null;

describe('decideVerdict', () => {
  it('verifies a linked, active agent whose card matches', async () => {
    const store = new MemoryStore();
    seed(store);
    const verdict = await decide(store, async () => chain());
    expect(verdict).toEqual({
      status: 'VERIFIED',
      reasons: [],
      merchant: {
        displayName: 'Ada Stall',
        country: 'NG',
        verifiedAt: '2026-11-20T08:00:00.000Z',
      },
      agent: {
        badgeId: BADGE,
        channels: ['web'],
        activeSince: '2026-11-21T09:00:00.000Z',
      },
      checkedAt: NOW.toISOString(),
      scope: VERDICT_SCOPE,
    });
  });

  it('rejects a badge that does not parse', async () => {
    const verdict = await decideVerdict({
      badgeInput: 'not-a-badge',
      trusted: TRUSTED,
      registry: { readAgent: async () => chain() },
      store: new MemoryStore(),
      now: NOW,
    });
    expect(verdict.status).toBe('NOT_VERIFIED');
    expect(verdict.reasons).toEqual(['invalid_badge']);
    expect(verdict.merchant).toBeUndefined();
  });

  it('rejects a badge from another registry', async () => {
    const verdict = await decideVerdict({
      badgeInput: BADGE,
      trusted: AGENT_REGISTRY.mainnet.cis8004,
      registry: { readAgent: async () => chain() },
      store: new MemoryStore(),
      fetchCard: cardOk,
      now: NOW,
    });
    expect(verdict.reasons).toEqual(['untrusted_registry']);
  });

  it('fails closed when the registry cannot be read', async () => {
    const missing = await decide(new MemoryStore(), async () => {
      throw new RegistryReadError('grpc down');
    });
    expect(missing.reasons).toEqual(['registry_unavailable']);

    const unconfigured = await decideVerdict({
      badgeInput: BADGE,
      trusted: TRUSTED,
      registry: null,
      store: new MemoryStore(),
      now: NOW,
    });
    expect(unconfigured.reasons).toEqual(['registry_unavailable']);
  });

  it('reports not_found when the chain has no agent', async () => {
    const verdict = await decide(new MemoryStore(), async () => null);
    expect(verdict.reasons).toEqual(['not_found']);
  });

  it('reports revoked, card_unavailable and card_hash_mismatch', async () => {
    const store = new MemoryStore();
    seed(store);
    const revoked = await decide(store, async () => chain({ status: 'Revoked' }));
    expect(revoked.reasons).toContain('revoked');
    expect(revoked.status).toBe('NOT_VERIFIED');

    const noCard = await decide(store, async () => chain({ agentUri: undefined }));
    expect(noCard.reasons).toEqual(['card_unavailable']);

    const noHash = await decide(store, async () => chain({ metadataHashHex: undefined }));
    expect(noHash.reasons).toEqual(['card_hash_mismatch']);

    const mismatch = await decide(
      store,
      async () => chain(),
      () =>
        Promise.resolve({
          ok: true as const,
          httpStatus: 200,
          sha256Hex: 'ff'.repeat(32),
          bytes: new Uint8Array(),
        }),
    );
    expect(mismatch.reasons).toEqual(['card_hash_mismatch']);

    const unavailable = await decide(
      store,
      async () => chain(),
      () => Promise.resolve({ ok: false as const, error: 'HTTP 404' }),
    );
    expect(unavailable.reasons).toEqual(['card_unavailable']);
  });

  it('reports not_linked when the badge was never linked, and suspended for our standing', async () => {
    const empty = new MemoryStore();
    const unlinked = await decide(empty, async () => chain());
    expect(unlinked.reasons).toEqual(['not_linked']);

    const store = new MemoryStore();
    seed(store, { status: 'suspended' });
    const suspended = await decide(store, async () => chain());
    expect(suspended.reasons).toEqual(['suspended']);
    expect(suspended.merchant?.displayName).toBe('Ada Stall');

    const revokedStanding = new MemoryStore();
    seed(revokedStanding, { status: 'revoked' });
    const standing = await decide(revokedStanding, async () => chain());
    expect(standing.reasons).toEqual(['suspended']);
  });

  it('reports channel_mismatch only when a channel is passed and it was not registered', async () => {
    const store = new MemoryStore();
    seed(store);
    const web = await decide(store, async () => chain(), cardOk, 'web');
    expect(web.status).toBe('VERIFIED');

    const clone = await decide(store, async () => chain(), cardOk, 'whatsapp');
    expect(clone.status).toBe('NOT_VERIFIED');
    expect(clone.reasons).toEqual(['channel_mismatch']);
    expect(clone.agent?.channels).toEqual(['web']);

    const garbage = await decide(store, async () => chain(), cardOk, 'telegram');
    expect(garbage.reasons).toEqual(['channel_mismatch']);

    const omitted = await decide(store, async () => chain());
    expect(omitted.status).toBe('VERIFIED');
  });

  it('fails closed when the standing store is missing, and does not call that a missing link', async () => {
    const verdict = await decide(null, async () => chain());
    expect(verdict.reasons).toEqual(['registry_unavailable']);
    expect(verdict.status).toBe('NOT_VERIFIED');
  });
});

describe('cachedVerdict', () => {
  it('serves a second check from the cache', async () => {
    const store = new MemoryStore();
    seed(store);
    const read = vi.fn(async () => chain());
    const values = new Map<string, string>();
    const cache: VerdictCache = {
      get(key: string) {
        return Promise.resolve(values.get(key) ?? null);
      },
      set(key: string, value: string) {
        values.set(key, value);
        return Promise.resolve();
      },
    };
    const first = await cachedVerdict({
      badgeInput: BADGE,
      trusted: TRUSTED,
      registry: { readAgent: read },
      store,
      fetchCard: cardOk,
      cache,
      ttlSeconds: 30,
      now: NOW,
    });
    const second = await cachedVerdict({
      badgeInput: BADGE,
      trusted: TRUSTED,
      registry: { readAgent: read },
      store,
      fetchCard: cardOk,
      cache,
      ttlSeconds: 30,
      now: NOW,
    });
    expect(second).toEqual(first);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not cache a registry outage', async () => {
    const read = vi.fn(async () => {
      throw new RegistryReadError('down');
    });
    const cache: VerdictCache = {
      get: () => Promise.resolve(null),
      set: vi.fn(() => Promise.resolve()),
    };
    await cachedVerdict({
      badgeInput: BADGE,
      trusted: TRUSTED,
      registry: { readAgent: read },
      store: new MemoryStore(),
      cache,
      ttlSeconds: 30,
      now: NOW,
    });
    expect(cache.set).not.toHaveBeenCalled();
  });
});
