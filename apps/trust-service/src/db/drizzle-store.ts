import { and, eq, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { agent, apiKey, merchant, receipt, report, verificationSession } from './schema.ts';
import type {
  AgentRow,
  ApiKeyRow,
  MerchantRow,
  NewMerchant,
  ReceiptRow,
  ReportRow,
  SessionRow,
  SessionStatus,
  Store,
} from './types.ts';

type DB = PostgresJsDatabase;

function asMerchant(row: typeof merchant.$inferSelect): MerchantRow {
  return {
    id: row.id,
    displayName: row.displayName,
    walletAccount: row.walletAccount,
    verificationMethod: row.verificationMethod as MerchantRow['verificationMethod'],
    disclosedAttributes: row.disclosedAttributes,
    verifiedAt: row.verifiedAt,
    auditRecordRef: row.auditRecordRef,
    createdAt: row.createdAt,
  };
}

function asSession(row: typeof verificationSession.$inferSelect): SessionRow {
  return {
    id: row.id,
    walletAccount: row.walletAccount,
    connectionId: row.connectionId,
    nonceHex: row.nonceHex,
    requestJson: row.requestJson,
    anchorTxHash: row.anchorTxHash,
    status: row.status as SessionStatus,
    expiresAt: row.expiresAt,
    consoleTokenHash: row.consoleTokenHash,
    consoleTokenExpiresAt: row.consoleTokenExpiresAt,
    merchantId: row.merchantId,
    createdAt: row.createdAt,
  };
}

function asAgent(row: typeof agent.$inferSelect): AgentRow {
  return {
    id: row.id,
    merchantId: row.merchantId,
    badgeId: row.badgeId,
    agentCardUri: row.agentCardUri,
    channels: row.channels,
    status: row.status as AgentRow['status'],
    createdAt: row.createdAt,
  };
}

export class DrizzleStore implements Store {
  constructor(private readonly db: DB) {}

  async insertSession(row: SessionRow): Promise<void> {
    await this.db.insert(verificationSession).values(row);
  }

  async getSession(id: string): Promise<SessionRow | null> {
    const [row] = await this.db
      .select()
      .from(verificationSession)
      .where(eq(verificationSession.id, id))
      .limit(1);
    return row ? asSession(row) : null;
  }

  async claimSession(id: string): Promise<boolean> {
    const rows = await this.db
      .update(verificationSession)
      .set({ status: 'verifying' })
      .where(and(eq(verificationSession.id, id), eq(verificationSession.status, 'pending')))
      .returning({ id: verificationSession.id });
    return rows.length === 1;
  }

  async releaseSession(id: string): Promise<void> {
    await this.db
      .update(verificationSession)
      .set({ status: 'pending' })
      .where(and(eq(verificationSession.id, id), eq(verificationSession.status, 'verifying')));
  }

  async finishSession(
    id: string,
    patch: { consoleTokenHash: string; consoleTokenExpiresAt: Date; merchantId: string },
  ): Promise<boolean> {
    const rows = await this.db
      .update(verificationSession)
      .set({
        status: 'verified',
        consoleTokenHash: patch.consoleTokenHash,
        consoleTokenExpiresAt: patch.consoleTokenExpiresAt,
        merchantId: patch.merchantId,
      })
      .where(and(eq(verificationSession.id, id), eq(verificationSession.status, 'verifying')))
      .returning({ id: verificationSession.id });
    return rows.length === 1;
  }

  async upsertMerchant(row: NewMerchant): Promise<MerchantRow> {
    const createdAt = row.createdAt ?? new Date();
    const [saved] = await this.db
      .insert(merchant)
      .values({ ...row, createdAt })
      .onConflictDoUpdate({
        target: merchant.walletAccount,
        set: {
          displayName: row.displayName,
          verificationMethod: row.verificationMethod,
          disclosedAttributes: row.disclosedAttributes,
          verifiedAt: row.verifiedAt,
          auditRecordRef: row.auditRecordRef,
        },
      })
      .returning();
    if (!saved) throw new Error('merchant upsert returned no row');
    return asMerchant(saved);
  }

  async getMerchant(id: string): Promise<MerchantRow | null> {
    const [row] = await this.db.select().from(merchant).where(eq(merchant.id, id)).limit(1);
    return row ? asMerchant(row) : null;
  }

  async getSessionByTokenHash(hash: string): Promise<SessionRow | null> {
    const [row] = await this.db
      .select()
      .from(verificationSession)
      .where(eq(verificationSession.consoleTokenHash, hash))
      .limit(1);
    return row ? asSession(row) : null;
  }

  async getAgent(id: string): Promise<AgentRow | null> {
    const [row] = await this.db.select().from(agent).where(eq(agent.id, id)).limit(1);
    return row ? asAgent(row) : null;
  }

  async getAgentByBadge(badgeId: string): Promise<AgentRow | null> {
    const [row] = await this.db.select().from(agent).where(eq(agent.badgeId, badgeId)).limit(1);
    return row ? asAgent(row) : null;
  }

  async insertAgent(row: AgentRow): Promise<void> {
    await this.db.insert(agent).values(row);
  }

  async insertApiKey(row: ApiKeyRow): Promise<void> {
    await this.db.insert(apiKey).values(row);
  }

  async insertReport(row: ReportRow): Promise<void> {
    await this.db.insert(report).values(row);
  }

  async getApiKeyByHash(hash: string): Promise<ApiKeyRow | null> {
    const [row] = await this.db.select().from(apiKey).where(eq(apiKey.keyHash, hash)).limit(1);
    return row ?? null;
  }

  async insertReceipt(row: ReceiptRow): Promise<void> {
    await this.db.insert(receipt).values(row);
  }

  async getReceipt(id: string): Promise<ReceiptRow | null> {
    const [row] = await this.db.select().from(receipt).where(eq(receipt.id, id)).limit(1);
    if (!row) return null;
    const offer = row.offer as ReceiptRow['offer'];
    return { ...row, offer };
  }

  async setReceiptPayment(id: string, paymentRef: string): Promise<boolean> {
    const updated = await this.db
      .update(receipt)
      .set({ paymentRef })
      .where(and(eq(receipt.id, id), isNull(receipt.paymentRef)))
      .returning({ id: receipt.id });
    return updated.length > 0;
  }
}

/** Used by the migrator and health check. Not part of the store interface. */
export async function pingPostgres(db: DB): Promise<void> {
  await db.execute(sql`select 1`);
}
