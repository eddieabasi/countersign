import { z } from 'zod';

/** Channels a merchant can bind a badge to. A verify call later checks the one in use. */
export const AGENT_CHANNELS = ['web', 'whatsapp', 'instagram', 'email', 'domain'] as const;
export type AgentChannel = (typeof AGENT_CHANNELS)[number];

export const AGENT_CHANNEL_LABELS: Record<AgentChannel, string> = {
  web: 'Web chat',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  email: 'Email',
  domain: 'Domain',
};

const account = z
  .string()
  .trim()
  .regex(/^[1-9A-HJ-NP-Za-km-z]{40,60}$/, 'expected a Concordium account address');

const displayName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((s) => {
    for (let i = 0; i < s.length; i += 1) {
      if (s.charCodeAt(i) < 32) return false;
    }
    return true;
  }, 'display name has control characters');

export const ProofRequestSchema = z.object({
  walletAccount: account,
  connectionId: z.string().trim().min(1).max(200),
});
export type ProofRequestBody = z.infer<typeof ProofRequestSchema>;

export const ProofVerifySchema = z.object({
  sessionId: z.uuid(),
  displayName,
  presentation: z.unknown().refine((v) => v != null, 'presentation is required'),
});
export type ProofVerifyBody = z.infer<typeof ProofVerifySchema>;

export const LinkAgentSchema = z.object({
  badge: z.string().trim().min(1).max(160),
  channels: z.array(z.enum(AGENT_CHANNELS)).min(1).max(AGENT_CHANNELS.length),
});
export type LinkAgentBody = z.infer<typeof LinkAgentSchema>;

export type ProofRequestResponse = {
  sessionId: string;
  expiresAt: string;
  /** Anchored `ConcordiumVerificationRequestV1` JSON. Hand this to the wallet unchanged. */
  request: unknown;
};

export type ProofVerifyResponse = {
  merchant: {
    id: string;
    displayName: string;
    walletAccount: string;
    country?: string;
    verifiedAt: string;
    verificationMethod: 'individual';
  };
  /** Shown once. Send as `Authorization: Bearer` when linking an agent. */
  sessionToken: string;
};

export type RegistryCheck = { id: string; ok: boolean; detail: string };

export type RegistryPreview = {
  badge?: string;
  readyToLink: boolean;
  reasons: string[];
  checks: RegistryCheck[];
  agent?: {
    owner: string;
    status: 'Active' | 'Revoked';
    cardUri?: string;
    cardHashMatches?: boolean;
  };
};

export type LinkAgentResponse = {
  agent: {
    id: string;
    badgeId: string;
    channels: string[];
    status: 'active';
    agentCardUri: string;
    createdAt: string;
  };
  verifyUrl: string;
  widgetSnippet: string;
  /** Shown once. Only the hash is stored. */
  apiKey: string;
};
