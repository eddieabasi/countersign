-- Phase 1 schema. Receipts and reports are created now so later phases do not migrate
-- the core tables; nothing writes them yet.

CREATE TABLE merchant (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  wallet_account text NOT NULL UNIQUE,
  verification_method text NOT NULL CHECK (verification_method IN ('individual', 'lei')),
  disclosed_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  verified_at timestamptz NOT NULL,
  audit_record_ref text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE agent (
  id text PRIMARY KEY,
  merchant_id text NOT NULL REFERENCES merchant (id),
  badge_id text NOT NULL UNIQUE,
  agent_card_uri text NOT NULL,
  channels text[] NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'suspended', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE receipt (
  id text PRIMARY KEY,
  agent_id text NOT NULL REFERENCES agent (id),
  buyer_ref_hash text NOT NULL,
  offer jsonb NOT NULL,
  price text NOT NULL,
  currency text NOT NULL,
  terms_hash text NOT NULL,
  anchor_tx_hash text,
  payment_ref text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE report (
  id text PRIMARY KEY,
  agent_id text NOT NULL REFERENCES agent (id),
  reason text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE verification_session (
  id text PRIMARY KEY,
  wallet_account text NOT NULL,
  connection_id text NOT NULL,
  nonce_hex text NOT NULL,
  request_json jsonb NOT NULL,
  anchor_tx_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'verifying', 'verified', 'expired', 'failed')),
  expires_at timestamptz NOT NULL,
  console_token_hash text,
  console_token_expires_at timestamptz,
  merchant_id text REFERENCES merchant (id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX verification_session_token_hash
  ON verification_session (console_token_hash)
  WHERE console_token_hash IS NOT NULL;

CREATE TABLE api_key (
  id text PRIMARY KEY,
  agent_id text NOT NULL REFERENCES agent (id),
  merchant_id text NOT NULL REFERENCES merchant (id),
  key_hash text NOT NULL UNIQUE,
  prefix text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
