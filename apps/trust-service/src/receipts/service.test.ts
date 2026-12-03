import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { sha256Hex } from '../db/secrets.ts';
import { MemoryStore } from '../db/memory.ts';
import type { AgentRow, ApiKeyRow, MerchantRow } from '../db/types.ts';
import { MockProtocolLevelLocks } from '../payments/mock-escrow.ts';
import { checkoutReceipt, createReceipt, hashBuyerRef } from './service.ts';

const KEY = 'cs_test_unit_key';
const cfg = loadConfig({ BUYER_REF_HASH_SALT: 'unit-salt-value' });

function seed(store: MemoryStore, status: AgentRow['status'] = 'active') {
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
    badgeId: 'JyP9YGLfHqYxwH3ktm562',
    agentCardUri: 'https://cards.example/a.json',
    channels: ['web'],
    status,
    createdAt: new Date('2026-11-21T09:00:00.000Z'),
  };
  const key: ApiKeyRow = {
    id: 'key-1',
    agentId: agent.id,
    merchantId: merchant.id,
    keyHash: sha256Hex(KEY),
    prefix: 'cs_test_unit_key',
    createdAt: new Date('2026-11-21T09:00:00.000Z'),
  };
  store.merchants.set(merchant.id, merchant);
  store.agents.set(agent.id, agent);
  store.apiKeys.push(key);
  return agent;
}

const input = {
  buyerRef: 'buyer@example.invalid',
  offer: { title: 'Linen sample', summary: 'One metre.' },
  price: '12.00',
  currency: 'EURQ',
  terms: 'Returns within 14 days.',
};

describe('receipts', () => {
  it('hashes the buyer reference and anchors when an anchorer is present', async () => {
    const store = new MemoryStore();
    const agent = seed(store);
    const receipt = await createReceipt({
      store,
      cfg,
      anchorer: { anchor: () => Promise.resolve('ab'.repeat(32)) },
      agent,
      input,
      now: new Date('2026-11-30T12:00:00.000Z'),
      id: 'rcpt_test',
    });
    expect(receipt.anchorStatus).toBe('anchored');
    expect(receipt.anchorTxHash).toBe('ab'.repeat(32));
    expect(receipt.merchant.displayName).toBe('Ada Stall');
    const stored = store.receipts.get('rcpt_test');
    expect(stored?.buyerRefHash).toBe(hashBuyerRef(input.buyerRef, cfg.BUYER_REF_HASH_SALT));
    expect(JSON.stringify(stored)).not.toContain(input.buyerRef);
  });

  it('keeps the receipt when anchoring is not configured', async () => {
    const store = new MemoryStore();
    const agent = seed(store);
    const receipt = await createReceipt({
      store,
      cfg,
      anchorer: null,
      agent,
      input,
      id: 'rcpt_pending',
    });
    expect(receipt.anchorStatus).toBe('pending');
    expect(receipt.anchorTxHash).toBeNull();
  });

  it('refuses a suspended agent', async () => {
    const store = new MemoryStore();
    const agent = seed(store, 'suspended');
    await expect(
      createReceipt({ store, cfg, anchorer: null, agent, input, id: 'rcpt_no' }),
    ).rejects.toThrow(/agent_not_active/);
  });

  it('checks out once through the mock escrow adapter', async () => {
    const store = new MemoryStore();
    const agent = seed(store);
    const escrow = new MockProtocolLevelLocks();
    await createReceipt({ store, cfg, anchorer: null, agent, input, id: 'rcpt_pay' });
    const paid = await checkoutReceipt({ store, escrow, receiptId: 'rcpt_pay', agent });
    expect(paid.receipt.paymentRef).toBe('mock-protocol-level-locks:escrow_rcpt_pay');
    expect(paid.x402.network.startsWith('ccd:4221')).toBe(true);
    expect(escrow.holds.size).toBe(1);
    await expect(checkoutReceipt({ store, escrow, receiptId: 'rcpt_pay', agent })).rejects.toThrow(
      /already_paid/,
    );
  });
});
