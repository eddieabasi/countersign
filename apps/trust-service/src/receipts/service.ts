import { VERDICT_SCOPE } from '@countersign/shared';
import { canonicalJson, encodeReceiptAnchor, sha256 } from '../concordium/anchor.ts';
import type { Config } from '../config.ts';
import { sha256Hex } from '../db/secrets.ts';
import type { AgentRow, MerchantRow, ReceiptRow, Store } from '../db/types.ts';
import type { MockProtocolLevelLocks } from '../payments/mock-escrow.ts';
import { mockPaymentRef } from '../payments/mock-escrow.ts';
import { x402Requirement, type X402Requirement } from '../payments/x402.ts';
import type { ReceiptAnchorer } from './anchorer.ts';

export type CreateReceiptInput = {
  buyerRef: string;
  offer: { title: string; summary?: string };
  price: string;
  currency: string;
  terms: string;
};

export type PublicReceipt = {
  id: string;
  offer: ReceiptRow['offer'];
  price: string;
  currency: string;
  termsHash: string;
  anchorTxHash: string | null;
  anchorStatus: 'anchored' | 'pending';
  paymentRef: string | null;
  createdAt: string;
  merchant: { displayName: string; country?: string; walletAccount: string };
  agent: { badgeId: string; channels: string[] };
  scope: typeof VERDICT_SCOPE;
};

export function hashBuyerRef(buyerRef: string, salt: string): string {
  return sha256Hex(`${salt}:${buyerRef}`);
}

export function receiptDocument(
  row: Pick<
    ReceiptRow,
    'id' | 'offer' | 'price' | 'currency' | 'termsHash' | 'buyerRefHash' | 'createdAt'
  > & { agentBadge: string },
) {
  return {
    id: row.id,
    agentBadge: row.agentBadge,
    offer: row.offer,
    price: row.price,
    currency: row.currency,
    termsHash: row.termsHash,
    buyerRefHash: row.buyerRefHash,
    createdAt: row.createdAt.toISOString(),
  };
}

function toPublic(row: ReceiptRow, agent: AgentRow, merchant: MerchantRow): PublicReceipt {
  const country = merchant.disclosedAttributes['countryOfResidence'];
  return {
    id: row.id,
    offer: row.offer,
    price: row.price,
    currency: row.currency,
    termsHash: row.termsHash,
    anchorTxHash: row.anchorTxHash,
    anchorStatus: row.anchorTxHash ? 'anchored' : 'pending',
    paymentRef: row.paymentRef,
    createdAt: row.createdAt.toISOString(),
    merchant: {
      displayName: merchant.displayName,
      ...(country ? { country } : {}),
      walletAccount: merchant.walletAccount,
    },
    agent: { badgeId: agent.badgeId, channels: agent.channels },
    scope: VERDICT_SCOPE,
  };
}

export async function loadPublicReceipt(store: Store, id: string): Promise<PublicReceipt | null> {
  const row = await store.getReceipt(id);
  if (!row) return null;
  const agent = await store.getAgent(row.agentId);
  if (!agent) return null;
  const merchant = await store.getMerchant(agent.merchantId);
  if (!merchant) return null;
  return toPublic(row, agent, merchant);
}

export async function createReceipt(opts: {
  store: Store;
  cfg: Config;
  anchorer: ReceiptAnchorer | null;
  agent: AgentRow;
  input: CreateReceiptInput;
  now?: Date;
  id?: string;
}): Promise<PublicReceipt> {
  if (opts.agent.status !== 'active') {
    throw Object.assign(new Error('agent_not_active'), { statusCode: 409 });
  }
  const merchant = await opts.store.getMerchant(opts.agent.merchantId);
  if (!merchant) throw Object.assign(new Error('merchant_missing'), { statusCode: 409 });
  const now = opts.now ?? new Date();
  const id = opts.id ?? `rcpt_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
  const row: ReceiptRow = {
    id,
    agentId: opts.agent.id,
    buyerRefHash: hashBuyerRef(opts.input.buyerRef, opts.cfg.BUYER_REF_HASH_SALT),
    offer: opts.input.offer,
    price: opts.input.price,
    currency: opts.input.currency,
    termsHash: sha256Hex(opts.input.terms),
    anchorTxHash: null,
    paymentRef: null,
    createdAt: now,
  };
  const document = receiptDocument({ ...row, agentBadge: opts.agent.badgeId });
  const anchorBytes = encodeReceiptAnchor(sha256(canonicalJson(document)), { rid: id });
  if (opts.anchorer) {
    try {
      row.anchorTxHash = await opts.anchorer.anchor(anchorBytes);
    } catch {
      row.anchorTxHash = null;
    }
  }
  await opts.store.insertReceipt(row);
  return toPublic(row, opts.agent, merchant);
}

export async function checkoutReceipt(opts: {
  store: Store;
  escrow: MockProtocolLevelLocks;
  receiptId: string;
  agent: AgentRow;
}): Promise<{ receipt: PublicReceipt; escrowId: string; x402: X402Requirement }> {
  const row = await opts.store.getReceipt(opts.receiptId);
  if (!row || row.agentId !== opts.agent.id) {
    throw Object.assign(new Error('not_found'), { statusCode: 404 });
  }
  if (row.paymentRef) throw Object.assign(new Error('already_paid'), { statusCode: 409 });
  const merchant = await opts.store.getMerchant(opts.agent.merchantId);
  if (!merchant) throw Object.assign(new Error('merchant_missing'), { statusCode: 409 });
  const held = opts.escrow.hold({
    receiptId: row.id,
    price: row.price,
    currency: row.currency,
  });
  const paymentRef = mockPaymentRef(held.escrowId);
  const saved = await opts.store.setReceiptPayment(row.id, paymentRef);
  if (!saved) throw Object.assign(new Error('already_paid'), { statusCode: 409 });
  const paid = await opts.store.getReceipt(row.id);
  if (!paid) throw Object.assign(new Error('not_found'), { statusCode: 404 });
  return {
    receipt: toPublic(paid, opts.agent, merchant),
    escrowId: held.escrowId,
    x402: x402Requirement({
      receiptId: row.id,
      price: row.price,
      currency: row.currency,
      payTo: merchant.walletAccount,
    }),
  };
}
