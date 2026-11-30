import { jsonb, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const merchant = pgTable('merchant', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  walletAccount: text('wallet_account').notNull().unique(),
  verificationMethod: text('verification_method').notNull(),
  disclosedAttributes: jsonb('disclosed_attributes').$type<Record<string, string>>().notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'date' }).notNull(),
  auditRecordRef: text('audit_record_ref').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
});

export const agent = pgTable('agent', {
  id: text('id').primaryKey(),
  merchantId: text('merchant_id')
    .notNull()
    .references(() => merchant.id),
  badgeId: text('badge_id').notNull().unique(),
  agentCardUri: text('agent_card_uri').notNull(),
  channels: text('channels').array().notNull(),
  status: text('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
});

export const receipt = pgTable('receipt', {
  id: text('id').primaryKey(),
  agentId: text('agent_id')
    .notNull()
    .references(() => agent.id),
  buyerRefHash: text('buyer_ref_hash').notNull(),
  offer: jsonb('offer').notNull(),
  price: text('price').notNull(),
  currency: text('currency').notNull(),
  termsHash: text('terms_hash').notNull(),
  anchorTxHash: text('anchor_tx_hash'),
  paymentRef: text('payment_ref'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
});

export const report = pgTable('report', {
  id: text('id').primaryKey(),
  agentId: text('agent_id')
    .notNull()
    .references(() => agent.id),
  reason: text('reason').notNull(),
  status: text('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
});

export const verificationSession = pgTable(
  'verification_session',
  {
    id: text('id').primaryKey(),
    walletAccount: text('wallet_account').notNull(),
    connectionId: text('connection_id').notNull(),
    nonceHex: text('nonce_hex').notNull(),
    requestJson: jsonb('request_json').notNull(),
    anchorTxHash: text('anchor_tx_hash').notNull(),
    status: text('status').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    consoleTokenHash: text('console_token_hash'),
    consoleTokenExpiresAt: timestamp('console_token_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    merchantId: text('merchant_id').references(() => merchant.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('verification_session_token_hash')
      .on(table.consoleTokenHash)
      .where(sql`${table.consoleTokenHash} IS NOT NULL`),
  ],
);

export const apiKey = pgTable('api_key', {
  id: text('id').primaryKey(),
  agentId: text('agent_id')
    .notNull()
    .references(() => agent.id),
  merchantId: text('merchant_id')
    .notNull()
    .references(() => merchant.id),
  keyHash: text('key_hash').notNull().unique(),
  prefix: text('prefix').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
});
