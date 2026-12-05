import { describe, expect, it } from 'vitest';
import { DEMO_FIXTURE, seedDemoFixture } from './demo-fixture.ts';
import { MemoryStore } from './memory.ts';
import { sha256Hex } from './secrets.ts';

const TOKEN = 'cs_test_demo_seller_key_value';

describe('seedDemoFixture', () => {
  it('links the testnet fixture once and stores only the key hash', async () => {
    const store = new MemoryStore();
    await seedDemoFixture(store, TOKEN);
    await seedDemoFixture(store, `  ${TOKEN}  `);

    expect(store.agents.size).toBe(1);
    const agent = await store.getAgentByBadge(DEMO_FIXTURE.badgeId);
    expect(agent?.channels).toEqual(['web']);
    expect(agent?.status).toBe('active');
    expect(agent?.agentCardUri).toBe(DEMO_FIXTURE.agentCardUri);

    const merchant = agent ? await store.getMerchant(agent.merchantId) : null;
    expect(merchant?.displayName).toBe('Bob');
    expect(merchant?.walletAccount).toBe(DEMO_FIXTURE.walletAccount);
    expect(merchant?.auditRecordRef).toBe(DEMO_FIXTURE.auditRecordRef);
    expect(merchant?.disclosedAttributes).toEqual({});

    expect(store.apiKeys).toHaveLength(1);
    expect(store.apiKeys[0]?.keyHash).toBe(sha256Hex(TOKEN));
    expect(JSON.stringify(store.apiKeys)).not.toContain(TOKEN);
  });

  it('refuses a short key', async () => {
    await expect(seedDemoFixture(new MemoryStore(), 'short')).rejects.toThrow(/16/);
  });
});
