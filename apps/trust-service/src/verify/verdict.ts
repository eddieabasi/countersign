import {
  AGENT_CHANNELS,
  VERDICT_SCOPE,
  VerdictSchema,
  type AgentChannel,
  type Verdict,
  type VerdictReason,
} from '@countersign/shared';
import type { ContractRef } from '@countersign/shared';
import { InvalidBadgeError, isRegistry, parseBadge } from '../concordium/badge.ts';
import { fetchCardSha256, type CardFetchResult } from '../concordium/card.ts';
import { RegistryReadError, type AgentRecord } from '../concordium/registry.ts';
import type { Store } from '../db/types.ts';
import type { RegistrySource } from '../registry/source.ts';

export type VerdictCache = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
};

export const noopCache: VerdictCache = {
  get: () => Promise.resolve(null),
  set: () => Promise.resolve(),
};

const CHANNELS = new Set<string>(AGENT_CHANNELS);

export function normalizeChannel(input: string | undefined): AgentChannel | undefined {
  if (!input) return undefined;
  const value = input.trim().toLowerCase();
  if (!value) return undefined;
  return CHANNELS.has(value) ? (value as AgentChannel) : undefined;
}

function finish(
  reasons: VerdictReason[],
  now: Date,
  extra?: { merchant?: Verdict['merchant']; agent?: Verdict['agent'] },
): Verdict {
  const verdict: Verdict = {
    status: reasons.length === 0 ? 'VERIFIED' : 'NOT_VERIFIED',
    reasons,
    checkedAt: now.toISOString(),
    scope: VERDICT_SCOPE,
  };
  if (extra?.merchant) verdict.merchant = extra.merchant;
  if (extra?.agent) verdict.agent = extra.agent;
  return verdict;
}

/**
 * Public verdict. VERIFIED only when the registry record is active, the card hash matches,
 * the badge is linked to a verified merchant, Countersign has not suspended it, and — when a
 * channel is passed — that channel is one the merchant registered. Any uncertainty is NOT_VERIFIED.
 */
export async function decideVerdict(opts: {
  badgeInput: string;
  channel?: string;
  trusted: ContractRef;
  registry: RegistrySource | null;
  store: Store | null;
  fetchCard?: (uri: string) => Promise<CardFetchResult>;
  now?: Date;
}): Promise<Verdict> {
  const now = opts.now ?? new Date();
  const fetchCard = opts.fetchCard ?? fetchCardSha256;
  const reasons: VerdictReason[] = [];

  let parsed;
  try {
    parsed = parseBadge(opts.badgeInput);
  } catch (error) {
    if (error instanceof InvalidBadgeError || error instanceof Error) {
      return finish(['invalid_badge'], now);
    }
    return finish(['invalid_badge'], now);
  }
  if (!isRegistry(parsed, opts.trusted)) return finish(['untrusted_registry'], now);
  if (!opts.registry) return finish(['registry_unavailable'], now);

  let record: AgentRecord | null;
  try {
    record = await opts.registry.readAgent(parsed);
  } catch (error) {
    if (error instanceof RegistryReadError || error instanceof Error) {
      return finish(['registry_unavailable'], now);
    }
    return finish(['registry_unavailable'], now);
  }
  if (!record) return finish(['not_found'], now);
  if (record.status !== 'Active') reasons.push('revoked');

  if (!record.agentUri || !record.metadataHashHex) {
    reasons.push(record.agentUri ? 'card_hash_mismatch' : 'card_unavailable');
  } else {
    const card = await fetchCard(record.agentUri);
    if (!card.ok) reasons.push('card_unavailable');
    else if (card.sha256Hex.toLowerCase() !== record.metadataHashHex.toLowerCase()) {
      reasons.push('card_hash_mismatch');
    }
  }

  if (!opts.store) return finish([...reasons, 'registry_unavailable'], now);

  let linked;
  try {
    linked = await opts.store.getAgentByBadge(parsed.short);
  } catch {
    return finish([...reasons, 'registry_unavailable'], now);
  }
  if (!linked) return finish([...reasons, 'not_linked'], now);

  const agent = {
    badgeId: linked.badgeId,
    channels: linked.channels,
    activeSince: linked.createdAt.toISOString(),
  };
  if (linked.status === 'suspended' || linked.status === 'revoked') reasons.push('suspended');

  let merchantRow;
  try {
    merchantRow = await opts.store.getMerchant(linked.merchantId);
  } catch {
    return finish([...reasons, 'registry_unavailable'], now);
  }
  if (!merchantRow) return finish([...reasons, 'not_linked'], now, { agent });

  const country = merchantRow.disclosedAttributes['countryOfResidence'];
  const merchant = {
    displayName: merchantRow.displayName,
    ...(country ? { country } : {}),
    verifiedAt: merchantRow.verifiedAt.toISOString(),
  };

  const rawChannel = opts.channel?.trim();
  if (rawChannel) {
    const channel = normalizeChannel(rawChannel);
    if (!channel || !linked.channels.includes(channel)) reasons.push('channel_mismatch');
  }

  return finish(reasons, now, { merchant, agent });
}

export function verdictCacheKey(badge: string, channel: string | undefined): string {
  return `verdict:v1:${badge.trim()}:${(channel ?? '').trim().toLowerCase()}`;
}

/** Cache every decided verdict except dependency outages, which must be retried. */
export async function cachedVerdict(
  opts: Parameters<typeof decideVerdict>[0] & { cache: VerdictCache; ttlSeconds: number },
): Promise<Verdict> {
  const key = verdictCacheKey(opts.badgeInput, opts.channel);
  try {
    const hit = await opts.cache.get(key);
    if (hit) {
      const parsed = VerdictSchema.safeParse(JSON.parse(hit));
      if (parsed.success) return parsed.data;
    }
  } catch {
    // A broken cache is not a reason to fail the check.
  }
  const verdict = await decideVerdict(opts);
  if (!verdict.reasons.includes('registry_unavailable')) {
    try {
      await opts.cache.set(key, JSON.stringify(verdict), opts.ttlSeconds);
    } catch {
      // Serving the fresh verdict matters more than storing it.
    }
  }
  return verdict;
}
