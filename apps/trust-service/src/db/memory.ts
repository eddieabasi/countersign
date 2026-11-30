import type {
  AgentRow,
  ApiKeyRow,
  MerchantRow,
  NewMerchant,
  ReportRow,
  SessionRow,
  Store,
} from './types.ts';

/** In-memory store for unit tests and for running the service without Postgres. */
export class MemoryStore implements Store {
  readonly sessions = new Map<string, SessionRow>();
  readonly merchants = new Map<string, MerchantRow>();
  readonly agents = new Map<string, AgentRow>();
  readonly apiKeys: ApiKeyRow[] = [];
  readonly reports: ReportRow[] = [];

  insertSession(row: SessionRow): Promise<void> {
    this.sessions.set(row.id, { ...row });
    return Promise.resolve();
  }

  getSession(id: string): Promise<SessionRow | null> {
    const row = this.sessions.get(id);
    return Promise.resolve(row ? { ...row } : null);
  }

  claimSession(id: string): Promise<boolean> {
    const row = this.sessions.get(id);
    if (!row || row.status !== 'pending') return Promise.resolve(false);
    row.status = 'verifying';
    return Promise.resolve(true);
  }

  releaseSession(id: string): Promise<void> {
    const row = this.sessions.get(id);
    if (row?.status === 'verifying') row.status = 'pending';
    return Promise.resolve();
  }

  finishSession(
    id: string,
    patch: { consoleTokenHash: string; consoleTokenExpiresAt: Date; merchantId: string },
  ): Promise<boolean> {
    const row = this.sessions.get(id);
    if (!row || row.status !== 'verifying') return Promise.resolve(false);
    row.status = 'verified';
    row.consoleTokenHash = patch.consoleTokenHash;
    row.consoleTokenExpiresAt = patch.consoleTokenExpiresAt;
    row.merchantId = patch.merchantId;
    return Promise.resolve(true);
  }

  upsertMerchant(row: NewMerchant): Promise<MerchantRow> {
    const existing = [...this.merchants.values()].find(
      (m) => m.walletAccount === row.walletAccount,
    );
    if (existing) {
      existing.displayName = row.displayName;
      existing.verificationMethod = row.verificationMethod;
      existing.disclosedAttributes = { ...row.disclosedAttributes };
      existing.verifiedAt = row.verifiedAt;
      existing.auditRecordRef = row.auditRecordRef;
      return Promise.resolve({
        ...existing,
        disclosedAttributes: { ...existing.disclosedAttributes },
      });
    }
    const created: MerchantRow = {
      ...row,
      disclosedAttributes: { ...row.disclosedAttributes },
      createdAt: row.createdAt ?? new Date(),
    };
    this.merchants.set(created.id, created);
    return Promise.resolve({ ...created, disclosedAttributes: { ...created.disclosedAttributes } });
  }

  getMerchant(id: string): Promise<MerchantRow | null> {
    const row = this.merchants.get(id);
    return Promise.resolve(
      row ? { ...row, disclosedAttributes: { ...row.disclosedAttributes } } : null,
    );
  }

  getSessionByTokenHash(hash: string): Promise<SessionRow | null> {
    const row = [...this.sessions.values()].find((s) => s.consoleTokenHash === hash);
    return Promise.resolve(row ? { ...row } : null);
  }

  getAgentByBadge(badgeId: string): Promise<AgentRow | null> {
    const row = [...this.agents.values()].find((a) => a.badgeId === badgeId);
    return Promise.resolve(row ? { ...row, channels: [...row.channels] } : null);
  }

  insertAgent(row: AgentRow): Promise<void> {
    if ([...this.agents.values()].some((a) => a.badgeId === row.badgeId)) {
      const err = new Error('duplicate badge') as Error & { code: string };
      err.code = '23505';
      return Promise.reject(err);
    }
    this.agents.set(row.id, { ...row, channels: [...row.channels] });
    return Promise.resolve();
  }

  insertApiKey(row: ApiKeyRow): Promise<void> {
    this.apiKeys.push({ ...row });
    return Promise.resolve();
  }

  insertReport(row: ReportRow): Promise<void> {
    this.reports.push({ ...row });
    return Promise.resolve();
  }
}
