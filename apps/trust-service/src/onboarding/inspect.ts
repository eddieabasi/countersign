import type { ContractRef, RegistryPreview } from '@countersign/shared';
import { InvalidBadgeError, isRegistry, parseBadge } from '../concordium/badge.ts';
import { fetchCardSha256, type CardFetchResult } from '../concordium/card.ts';
import { RegistryReadError, type AgentRecord } from '../concordium/registry.ts';
import { sameAccount } from '../concordium/accounts.ts';
import type { RegistrySource } from '../registry/source.ts';

export type Inspection = RegistryPreview & { httpStatus: number };

const HTTP: Record<string, number> = {
  invalid_badge: 400,
  untrusted_registry: 400,
  registry_unavailable: 503,
  not_found: 404,
  revoked: 409,
  owner_mismatch: 403,
  card_unavailable: 409,
  card_hash_mismatch: 409,
};

function check(id: string, ok: boolean, detail: string): RegistryPreview['checks'][number] {
  return { id, ok, detail };
}

/**
 * Registry checks for linking. Any failure is a reason and `readyToLink` is false.
 * Card bytes are hashed here; the hosted service's own "hash matches" flag is not trusted.
 */
export async function inspectAgent(opts: {
  badgeInput: string;
  trusted: ContractRef;
  merchantWallet?: string;
  registry: RegistrySource;
  fetchCard?: (uri: string) => Promise<CardFetchResult>;
}): Promise<Inspection> {
  const checks: RegistryPreview['checks'] = [];
  const reasons: string[] = [];
  const fetchCard = opts.fetchCard ?? fetchCardSha256;

  let parsed;
  try {
    parsed = parseBadge(opts.badgeInput);
  } catch (e) {
    const detail = e instanceof InvalidBadgeError ? e.message : 'invalid badge';
    checks.push(check('badge', false, detail));
    return { readyToLink: false, reasons: ['invalid_badge'], checks, httpStatus: 400 };
  }
  checks.push(check('badge', true, parsed.short));

  if (!isRegistry(parsed, opts.trusted)) {
    checks.push(check('registry', false, 'badge is not from the trusted testnet registry'));
    return {
      badge: parsed.short,
      readyToLink: false,
      reasons: ['untrusted_registry'],
      checks,
      httpStatus: 400,
    };
  }
  checks.push(check('registry', true, `${opts.trusted.index},${opts.trusted.subindex}`));

  let record: AgentRecord | null;
  try {
    record = await opts.registry.readAgent(parsed);
  } catch (e) {
    const detail = e instanceof RegistryReadError ? e.message : 'registry read failed';
    checks.push(check('found', false, detail));
    return {
      badge: parsed.short,
      readyToLink: false,
      reasons: ['registry_unavailable'],
      checks,
      httpStatus: 503,
    };
  }
  if (!record) {
    checks.push(check('found', false, 'no agent for this badge'));
    return {
      badge: parsed.short,
      readyToLink: false,
      reasons: ['not_found'],
      checks,
      httpStatus: 404,
    };
  }
  checks.push(check('found', true, `token ${record.tokenId.toString()}`));

  const active = record.status === 'Active';
  checks.push(check('active', active, record.status));
  if (!active) reasons.push('revoked');

  if (opts.merchantWallet) {
    const owns = sameAccount(record.owner, opts.merchantWallet);
    checks.push(
      check(
        'owner',
        owns,
        owns ? 'badge owner matches the verified wallet' : 'badge owner is a different account',
      ),
    );
    if (!owns) reasons.push('owner_mismatch');
  }

  let cardHashMatches: boolean | undefined;
  if (!record.agentUri) {
    checks.push(check('card', false, 'agent has no card URI'));
    reasons.push('card_unavailable');
  } else if (!record.metadataHashHex) {
    checks.push(check('card', false, 'agent has no on-chain card hash'));
    reasons.push('card_hash_mismatch');
  } else {
    const card = await fetchCard(record.agentUri);
    if (!card.ok) {
      checks.push(check('card', false, card.error));
      reasons.push('card_unavailable');
    } else if (card.sha256Hex.toLowerCase() !== record.metadataHashHex.toLowerCase()) {
      checks.push(check('card', false, 'served card hash does not match the chain'));
      reasons.push('card_hash_mismatch');
      cardHashMatches = false;
    } else {
      checks.push(check('card', true, 'card hash matches the chain'));
      cardHashMatches = true;
    }
  }

  const first = reasons[0];
  return {
    badge: parsed.short,
    readyToLink: reasons.length === 0,
    reasons,
    checks,
    httpStatus: first ? (HTTP[first] ?? 409) : 200,
    agent: {
      owner: record.owner,
      status: record.status,
      ...(record.agentUri ? { cardUri: record.agentUri } : {}),
      ...(cardHashMatches !== undefined ? { cardHashMatches } : {}),
    },
  };
}

export function issueArtifacts(
  appUrl: string,
  badge: string,
  channels: string[],
  trustServiceUrl: string,
) {
  const base = appUrl.replace(/\/$/, '');
  const trust = trustServiceUrl.replace(/\/$/, '');
  const verifyUrl = `${base}/verify/${encodeURIComponent(badge)}`;
  const channel = channels[0] ?? '';
  const widgetSnippet =
    `<script src="${base}/widget.js" data-badge="${badge}" data-channel="${channel}" ` +
    `data-channels="${channels.join(',')}" data-trust="${trust}" data-verify="${verifyUrl}" async></script>`;
  return { verifyUrl, widgetSnippet };
}
