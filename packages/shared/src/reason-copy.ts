import type { VerdictReason } from './verdict.ts';

/** Buyer-facing sentence for each fail-closed reason. The code stays in the API. */
export const VERDICT_REASON_COPY: Record<VerdictReason, string> = {
  invalid_badge: 'This does not look like a Concordium badge.',
  not_found: 'No agent is registered for this badge.',
  untrusted_registry: 'This badge is not from the Concordium registry Countersign trusts.',
  revoked: 'The badge was revoked on Concordium.',
  card_unavailable: 'The agent card could not be read, so its fingerprint was not checked.',
  card_hash_mismatch: 'The agent card does not match the fingerprint on Concordium.',
  suspended: 'Countersign has suspended this agent.',
  not_linked: 'This badge is not linked to a verified Countersign business.',
  channel_mismatch: 'This badge is being presented on a channel the business did not register.',
  registry_unavailable: 'The check could not be completed. Treat this agent as not verified.',
};
