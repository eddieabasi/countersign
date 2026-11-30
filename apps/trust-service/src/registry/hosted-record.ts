import { z } from 'zod';
import { RegistryReadError, type AgentRecord } from '../concordium/registry.ts';

const CheckBadgeSchema = z.object({
  token_address: z.string(),
  token_id: z.number().int().nonnegative().optional(),
  on_chain: z
    .object({
      owner_account: z.string(),
      status: z.enum(['Active', 'Revoked']),
      agent_uri: z.string().nullable().optional(),
      metadata_hash_hex: z.string().nullable().optional(),
    })
    .nullable(),
  checks: z.object({
    on_chain_agent_found: z.boolean(),
  }),
});

/**
 * Map a hosted `check-badge` body onto the same record the chain reader returns.
 * A shape we do not recognise throws, so a partial response can never look verified.
 * `null` means the registry says there is no agent.
 */
export function agentFromCheckBadge(
  body: unknown,
  expected: { short: string; tokenId: bigint },
): AgentRecord | null {
  const parsed = CheckBadgeSchema.safeParse(body);
  if (!parsed.success) {
    throw new RegistryReadError(`hosted check-badge shape: ${z.prettifyError(parsed.error)}`);
  }
  const row = parsed.data;
  if (row.token_address !== expected.short) {
    throw new RegistryReadError('hosted check-badge returned a different badge');
  }
  if (!row.checks.on_chain_agent_found || !row.on_chain) return null;

  const record: AgentRecord = {
    tokenId: expected.tokenId,
    owner: row.on_chain.owner_account,
    status: row.on_chain.status,
  };
  if (row.token_id !== undefined) {
    if (!Number.isSafeInteger(row.token_id) || BigInt(row.token_id) !== expected.tokenId) {
      throw new RegistryReadError('hosted token id does not match the badge');
    }
  }
  if (row.on_chain.agent_uri) record.agentUri = row.on_chain.agent_uri;
  if (row.on_chain.metadata_hash_hex)
    record.metadataHashHex = row.on_chain.metadata_hash_hex.toLowerCase();
  return record;
}
