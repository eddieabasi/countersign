export type MerchantRow = {
  id: string;
  displayName: string;
  walletAccount: string;
  verificationMethod: 'individual' | 'lei';
  disclosedAttributes: Record<string, string>;
  verifiedAt: Date;
  auditRecordRef: string;
  createdAt: Date;
};

export type SessionStatus = 'pending' | 'verifying' | 'verified' | 'expired' | 'failed';

export type SessionRow = {
  id: string;
  walletAccount: string;
  connectionId: string;
  nonceHex: string;
  requestJson: unknown;
  anchorTxHash: string;
  status: SessionStatus;
  expiresAt: Date;
  consoleTokenHash: string | null;
  consoleTokenExpiresAt: Date | null;
  merchantId: string | null;
  createdAt: Date;
};

export type AgentRow = {
  id: string;
  merchantId: string;
  badgeId: string;
  agentCardUri: string;
  channels: string[];
  status: 'active' | 'suspended' | 'revoked';
  createdAt: Date;
};

export type ApiKeyRow = {
  id: string;
  agentId: string;
  merchantId: string;
  keyHash: string;
  prefix: string;
  createdAt: Date;
};

export type ReceiptRow = {
  id: string;
  agentId: string;
  buyerRefHash: string;
  offer: { title: string; summary?: string };
  price: string;
  currency: string;
  termsHash: string;
  anchorTxHash: string | null;
  paymentRef: string | null;
  createdAt: Date;
};

export type ReportStatus = 'open' | 'dismissed' | 'confirmed';

export type ReportRow = {
  id: string;
  agentId: string;
  reason: string;
  status: ReportStatus;
  createdAt: Date;
};

export type NewMerchant = Omit<MerchantRow, 'createdAt'> & { createdAt?: Date };

export interface Store {
  insertSession(row: SessionRow): Promise<void>;
  getSession(id: string): Promise<SessionRow | null>;
  /** pending → verifying. False when the session is not pending. */
  claimSession(id: string): Promise<boolean>;
  /** verifying → pending, so a rejected proof can be retried on the same anchor. */
  releaseSession(id: string): Promise<void>;
  /** verifying → verified, once. False when the session is not verifying. */
  finishSession(
    id: string,
    patch: { consoleTokenHash: string; consoleTokenExpiresAt: Date; merchantId: string },
  ): Promise<boolean>;
  upsertMerchant(row: NewMerchant): Promise<MerchantRow>;
  getMerchant(id: string): Promise<MerchantRow | null>;
  getSessionByTokenHash(hash: string): Promise<SessionRow | null>;
  getAgentByBadge(badgeId: string): Promise<AgentRow | null>;
  getAgent(id: string): Promise<AgentRow | null>;
  insertAgent(row: AgentRow): Promise<void>;
  insertApiKey(row: ApiKeyRow): Promise<void>;
  getApiKeyByHash(hash: string): Promise<ApiKeyRow | null>;
  insertReport(row: ReportRow): Promise<void>;
  insertReceipt(row: ReceiptRow): Promise<void>;
  getReceipt(id: string): Promise<ReceiptRow | null>;
  /** Sets payment_ref once. False when the receipt is missing or already paid. */
  setReceiptPayment(id: string, paymentRef: string): Promise<boolean>;
}
