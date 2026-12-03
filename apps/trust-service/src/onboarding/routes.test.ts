import { describe, expect, it } from 'vitest';
import type { AgentRecord } from '../concordium/registry.ts';
import { RegistryReadError } from '../concordium/registry.ts';
import { loadConfig } from '../config.ts';
import { MemoryStore } from '../db/memory.ts';
import { sha256Hex } from '../db/secrets.ts';
import type { OnboardingCrypto } from './crypto.ts';
import { buildServer } from '../server.ts';

const BADGE = 'JyP9YGLfHqYxwH3ktm562';
const OWNER = '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU';
const HASH = 'cd'.repeat(32);

function agent(over: Partial<AgentRecord> = {}): AgentRecord {
  return {
    tokenId: 1000n,
    owner: OWNER,
    status: 'Active',
    agentUri: 'https://cards.example/a.json',
    metadataHashHex: HASH,
    ...over,
  };
}

async function harness(read: (badge: string) => Promise<AgentRecord | null> = async () => agent()) {
  const store = new MemoryStore();
  const crypto: OnboardingCrypto = {
    anchorProofRequest: async () => ({
      requestJson: { type: 'ConcordiumVerificationRequestV1', context: { given: [] } },
      anchorTxHash: 'aa'.repeat(32),
      nonceHex: 'bb'.repeat(32),
    }),
    verifyAndAudit: async () => ({
      ok: true,
      disclosed: { countryOfResidence: 'NG' },
      auditTxHash: 'cc'.repeat(32),
    }),
  };
  const app = await buildServer(loadConfig({ PUBLIC_APP_URL: 'http://localhost:3000' }), {
    store,
    crypto,
    registry: { readAgent: (badge) => read(badge.short) },
    fetchCard: () =>
      Promise.resolve({ ok: true, httpStatus: 200, sha256Hex: HASH, bytes: new Uint8Array() }),
    postgres: () => Promise.resolve('up'),
    redis: () => Promise.resolve('up'),
  });
  return { app, store, crypto };
}

async function verifiedSession(crypto?: Partial<OnboardingCrypto>) {
  const h = await harness();
  if (crypto?.verifyAndAudit) h.crypto.verifyAndAudit = crypto.verifyAndAudit;
  if (crypto?.anchorProofRequest) h.crypto.anchorProofRequest = crypto.anchorProofRequest;
  const created = await h.app.inject({
    method: 'POST',
    url: '/merchants/proof-request',
    payload: { walletAccount: OWNER, connectionId: 'browser-1' },
  });
  expect(created.statusCode).toBe(201);
  const { sessionId } = created.json<{ sessionId: string }>();
  const verified = await h.app.inject({
    method: 'POST',
    url: '/merchants/proof-verify',
    payload: { sessionId, displayName: 'Ada Stall', presentation: { secret: 'do-not-store' } },
  });
  return { ...h, sessionId, verified };
}

describe('merchant proof routes', () => {
  it('anchors a request and stores the session without a presentation', async () => {
    const { app, store } = await harness();
    const res = await app.inject({
      method: 'POST',
      url: '/merchants/proof-request',
      payload: { walletAccount: ` ${OWNER} `, connectionId: 'browser-1' },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json<{ sessionId: string; request: { type: string } }>();
    expect(body.request.type).toBe('ConcordiumVerificationRequestV1');
    const session = await store.getSession(body.sessionId);
    expect(session?.walletAccount).toBe(OWNER);
    expect(session?.status).toBe('pending');
    await app.close();
  });

  it('verifies, stores only the disclosed country, and rejects a replay', async () => {
    const { app, store, verified, sessionId } = await verifiedSession();
    expect(verified.statusCode).toBe(200);
    const body = verified.json<{
      sessionToken: string;
      merchant: { country?: string; id: string };
    }>();
    expect(body.merchant.country).toBe('NG');
    expect(body.sessionToken.startsWith('cs_sess_')).toBe(true);
    const merchant = [...store.merchants.values()][0];
    expect(merchant?.disclosedAttributes).toEqual({ countryOfResidence: 'NG' });
    expect(JSON.stringify(merchant)).not.toContain('do-not-store');
    expect(merchant?.auditRecordRef).toBe('cc'.repeat(32));
    const session = await store.getSession(sessionId);
    expect(session?.consoleTokenHash).toBe(sha256Hex(body.sessionToken));
    expect(session?.consoleTokenHash).not.toBe(body.sessionToken);

    const replay = await app.inject({
      method: 'POST',
      url: '/merchants/proof-verify',
      payload: { sessionId, displayName: 'Ada Stall', presentation: { secret: 'again' } },
    });
    expect(replay.statusCode).toBe(409);
    await app.close();
  });

  it('releases the session when the presentation is rejected so it can be retried', async () => {
    const h = await verifiedSession({
      verifyAndAudit: async () => ({ ok: false, reason: 'presentation_rejected' }),
    });
    expect(h.verified.statusCode).toBe(422);
    expect((await h.store.getSession(h.sessionId))?.status).toBe('pending');
    await h.app.close();
  });

  it('returns 503 and does not verify when the node or the audit anchor fails', async () => {
    for (const reason of ['node_unavailable', 'audit_anchor_failed'] as const) {
      const h = await verifiedSession({ verifyAndAudit: async () => ({ ok: false, reason }) });
      expect(h.verified.statusCode).toBe(503);
      expect(h.verified.json()).toMatchObject({ error: reason });
      expect(h.store.merchants.size).toBe(0);
      await h.app.close();
    }
  });

  it('rejects an expired session', async () => {
    const { app, store } = await harness();
    const created = await app.inject({
      method: 'POST',
      url: '/merchants/proof-request',
      payload: { walletAccount: OWNER, connectionId: 'browser-1' },
    });
    const { sessionId } = created.json<{ sessionId: string }>();
    const session = store.sessions.get(sessionId);
    if (!session) throw new Error('missing session');
    session.expiresAt = new Date(Date.now() - 1000);
    const res = await app.inject({
      method: 'POST',
      url: '/merchants/proof-verify',
      payload: { sessionId, displayName: 'Ada', presentation: {} },
    });
    expect(res.statusCode).toBe(410);
    await app.close();
  });

  it('maps an anchoring failure to 503 and stores nothing', async () => {
    const { app, store, crypto } = await harness();
    crypto.anchorProofRequest = async () => {
      const { AnchorUnavailableError } = await import('./crypto.ts');
      throw new AnchorUnavailableError('anchor_unconfigured', 'no key');
    };
    const res = await app.inject({
      method: 'POST',
      url: '/merchants/proof-request',
      payload: { walletAccount: OWNER, connectionId: 'browser-1' },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ error: 'anchor_unconfigured' });
    expect(store.sessions.size).toBe(0);
    await app.close();
  });
});

describe('POST /agents', () => {
  it('links an active matching badge, returns a one-time key, and refuses a second link', async () => {
    const { app, store, verified } = await verifiedSession();
    const token = verified.json<{ sessionToken: string }>().sessionToken;
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      headers: { authorization: `Bearer ${token}` },
      payload: { badge: BADGE, channels: ['web', 'email'] },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json<{ apiKey: string; verifyUrl: string; widgetSnippet: string }>();
    expect(body.apiKey.startsWith('cs_test_')).toBe(true);
    expect(body.verifyUrl).toBe(`http://localhost:3000/verify/${BADGE}`);
    expect(body.widgetSnippet).toContain(`data-badge="${BADGE}"`);
    expect(body.widgetSnippet).toContain('data-channel="web"');
    expect(body.widgetSnippet).toContain('data-channels="web,email"');
    expect(body.widgetSnippet).toContain('data-trust="http://localhost:4000"');
    expect(store.apiKeys[0]?.keyHash).toBe(sha256Hex(body.apiKey));
    expect(store.apiKeys[0]?.keyHash).not.toContain(body.apiKey);

    const again = await app.inject({
      method: 'POST',
      url: '/agents',
      headers: { authorization: `Bearer ${token}` },
      payload: { badge: BADGE, channels: ['web'] },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: 'already_linked', sameMerchant: true });
    expect(again.json()).not.toHaveProperty('apiKey');
    await app.close();
  });

  it('requires a bearer token', async () => {
    const { app } = await harness();
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { badge: BADGE, channels: ['web'] },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });

  it('fails closed on revoked, owner mismatch and a registry outage', async () => {
    const cases: {
      status: AgentRecord['status'] | 'throw';
      owner?: string;
      expectStatus: number;
      error: string;
    }[] = [
      { status: 'Revoked', expectStatus: 409, error: 'revoked' },
      {
        status: 'Active',
        owner: '3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4',
        expectStatus: 403,
        error: 'owner_mismatch',
      },
      { status: 'throw', expectStatus: 503, error: 'registry_unavailable' },
    ];
    for (const c of cases) {
      const h = await harness(async () => {
        if (c.status === 'throw') throw new RegistryReadError('down');
        return agent({ status: c.status, ...(c.owner ? { owner: c.owner } : {}) });
      });
      const created = await h.app.inject({
        method: 'POST',
        url: '/merchants/proof-request',
        payload: { walletAccount: OWNER, connectionId: 'browser-1' },
      });
      const { sessionId } = created.json<{ sessionId: string }>();
      const verified = await h.app.inject({
        method: 'POST',
        url: '/merchants/proof-verify',
        payload: { sessionId, displayName: 'Ada', presentation: {} },
      });
      const token = verified.json<{ sessionToken: string }>().sessionToken;
      const res = await h.app.inject({
        method: 'POST',
        url: '/agents',
        headers: { authorization: `Bearer ${token}` },
        payload: { badge: BADGE, channels: ['web'] },
      });
      expect(res.statusCode, c.error).toBe(c.expectStatus);
      expect(res.json(), c.error).toMatchObject({ error: c.error });
      expect(h.store.agents.size).toBe(0);
      await h.app.close();
    }
  });
});
