import { describe, expect, it } from 'vitest';
import { AGENT_REGISTRY, VERDICT_SCOPE } from '@countersign/shared';
import { loadConfig } from '../config.ts';
import { MemoryStore } from '../db/memory.ts';
import type { AgentRow, MerchantRow } from '../db/types.ts';
import { buildServer } from '../server.ts';
import type { VerdictCache } from './verdict.ts';

const BADGE = 'JyP9YGLfHqYxwH3ktm562';
const HASH = 'ab'.repeat(32);

function seed(store: MemoryStore) {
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
  const agent: AgentRow = {
    id: 'agent-1',
    merchantId: merchant.id,
    badgeId: BADGE,
    agentCardUri: 'https://cards.example/a.json',
    channels: ['web'],
    status: 'active',
    createdAt: new Date('2026-11-21T09:00:00.000Z'),
  };
  store.merchants.set(merchant.id, merchant);
  store.agents.set(agent.id, agent);
}

const record = {
  tokenId: 1000n,
  owner: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
  status: 'Active' as const,
  agentUri: 'https://cards.example/a.json',
  metadataHashHex: HASH,
};

function memoryCache(): VerdictCache & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    get: (key) => Promise.resolve(values.get(key) ?? null),
    set: (key, value) => {
      values.set(key, value);
      return Promise.resolve();
    },
  };
}

async function appFor(store: MemoryStore | null, cache = memoryCache()) {
  return buildServer(loadConfig({ PUBLIC_APP_URL: 'http://localhost:3000' }), {
    store,
    registry: { readAgent: async () => record },
    fetchCard: () =>
      Promise.resolve({
        ok: true as const,
        httpStatus: 200,
        sha256Hex: HASH,
        bytes: new Uint8Array(),
      }),
    cache,
    postgres: () => Promise.resolve('up'),
    redis: () => Promise.resolve('up'),
  });
}

describe('GET /verify/:badge', () => {
  it('returns VERIFIED with the scope line', async () => {
    const store = new MemoryStore();
    seed(store);
    const app = await appFor(store);
    const res = await app.inject({ method: 'GET', url: `/verify/${BADGE}` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: 'VERIFIED',
      reasons: [],
      merchant: { displayName: 'Ada Stall', country: 'NG' },
      scope: VERDICT_SCOPE,
    });
    await app.close();
  });

  it('returns 200 and channel_mismatch for a copied badge on another channel', async () => {
    const store = new MemoryStore();
    seed(store);
    const app = await appFor(store);
    const res = await app.inject({
      method: 'GET',
      url: `/verify/${BADGE}?channel=whatsapp`,
      headers: { origin: 'https://shop.example' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://shop.example');
    expect(res.json()).toMatchObject({
      status: 'NOT_VERIFIED',
      reasons: ['channel_mismatch'],
      agent: { channels: ['web'] },
    });
    expect(AGENT_REGISTRY.testnet.cis8004.index).toBe(12802);
    await app.close();
  });
});

describe('POST /reports', () => {
  it('opens a report without changing standing', async () => {
    const store = new MemoryStore();
    seed(store);
    const app = await appFor(store);
    const res = await app.inject({
      method: 'POST',
      url: '/reports',
      payload: { badge: BADGE, reason: 'Asked me to pay off-platform.' },
    });
    expect(res.statusCode).toBe(201);
    expect(store.reports).toHaveLength(1);
    expect(store.reports[0]?.status).toBe('open');
    expect(store.agents.get('agent-1')?.status).toBe('active');
    const missing = await app.inject({
      method: 'POST',
      url: '/reports',
      payload: { badge: 'JyP9V5dupAgxNyUmSS4CG', reason: 'no such agent' },
    });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });
});

describe('POST /mcp', () => {
  it('lists verify_agent and returns the verdict as structured content', async () => {
    const store = new MemoryStore();
    seed(store);
    const app = await appFor(store);
    const listed = await app.inject({
      method: 'POST',
      url: '/mcp',
      payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(listed.json().result.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'verify_agent',
      'create_receipt',
      'get_receipt',
    ]);
    const called = await app.inject({
      method: 'POST',
      url: '/mcp',
      payload: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'verify_agent', arguments: { badge: BADGE, channel: 'web' } },
      },
    });
    expect(called.json().result.structuredContent.status).toBe('VERIFIED');
    const note = await app.inject({
      method: 'POST',
      url: '/mcp',
      payload: { jsonrpc: '2.0', method: 'notifications/initialized' },
    });
    expect(note.statusCode).toBe(202);
    const missing = await app.inject({
      method: 'POST',
      url: '/mcp',
      payload: { jsonrpc: '2.0', id: 3, method: 'resources/list' },
    });
    expect(missing.json().error.code).toBe(-32601);
    await app.close();
  });
});
