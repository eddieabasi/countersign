import { sha256Hex } from './secrets.ts';
import type { AgentRow, ApiKeyRow, NewMerchant, Store } from './types.ts';

/**
 * Public-demo link for Concordium testnet fixture token 1000.
 * The card and owner were read from the hosted registry on 2026-12-05.
 * This is seed data so the shop, verify page and MCP check have a standing
 * record. It is not a ZK proof. `auditRecordRef` says so.
 */
export const DEMO_FIXTURE = {
  merchantId: 'mch_demo_fixture_1000',
  agentId: 'agt_demo_fixture_1000',
  displayName: 'Bob',
  walletAccount: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
  badgeId: 'JyP9YGLfHqYxwH3ktm562',
  agentCardUri:
    'https://agentcards.site/3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU/d7606d0555cb219c.json',
  channels: ['web'] as const,
  auditRecordRef: 'demo-seed:fixture-token-1000',
} as const;

const SEEDED_AT = new Date('2026-12-05T00:00:00.000Z');

/** Insert the fixture merchant, agent and API-key hash. A second call changes nothing. */
export async function seedDemoFixture(store: Store, apiKey: string): Promise<void> {
  const token = apiKey.trim();
  if (token.length < 16) {
    throw new Error('DEMO_SELLER_API_KEY must be at least 16 characters');
  }

  let agent = await store.getAgentByBadge(DEMO_FIXTURE.badgeId);
  if (!agent) {
    const merchant: NewMerchant = {
      id: DEMO_FIXTURE.merchantId,
      displayName: DEMO_FIXTURE.displayName,
      walletAccount: DEMO_FIXTURE.walletAccount,
      verificationMethod: 'individual',
      disclosedAttributes: {},
      verifiedAt: SEEDED_AT,
      auditRecordRef: DEMO_FIXTURE.auditRecordRef,
      createdAt: SEEDED_AT,
    };
    const saved = await store.upsertMerchant(merchant);
    const row: AgentRow = {
      id: DEMO_FIXTURE.agentId,
      merchantId: saved.id,
      badgeId: DEMO_FIXTURE.badgeId,
      agentCardUri: DEMO_FIXTURE.agentCardUri,
      channels: [...DEMO_FIXTURE.channels],
      status: 'active',
      createdAt: SEEDED_AT,
    };
    await store.insertAgent(row);
    agent = row;
  }

  const hash = sha256Hex(token);
  const existingKey = await store.getApiKeyByHash(hash);
  if (existingKey) return;

  const key: ApiKeyRow = {
    id: `key_demo_${hash.slice(0, 12)}`,
    agentId: agent.id,
    merchantId: agent.merchantId,
    keyHash: hash,
    prefix: token.slice(0, 16),
    createdAt: SEEDED_AT,
  };
  await store.insertApiKey(key);
}
