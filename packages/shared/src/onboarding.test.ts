import { describe, expect, it } from 'vitest';
import { LinkAgentSchema, ProofRequestSchema, ProofVerifySchema } from './onboarding.ts';

const ACCOUNT = '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU';

describe('onboarding schemas', () => {
  it('accepts a proof request', () => {
    expect(
      ProofRequestSchema.safeParse({ walletAccount: ACCOUNT, connectionId: 'wc-1' }).success,
    ).toBe(true);
  });

  it('rejects a display name with a control character', () => {
    const parsed = ProofVerifySchema.safeParse({
      sessionId: '00000000-0000-4000-8000-000000000001',
      displayName: 'acme\nstall',
      presentation: { type: 'presentation' },
    });
    expect(parsed.success).toBe(false);
  });

  it('requires at least one known channel', () => {
    expect(
      LinkAgentSchema.safeParse({ badge: 'JyP9YGLfHqYxwH3ktm562', channels: [] }).success,
    ).toBe(false);
    expect(
      LinkAgentSchema.safeParse({ badge: 'JyP9YGLfHqYxwH3ktm562', channels: ['fax'] }).success,
    ).toBe(false);
    expect(
      LinkAgentSchema.safeParse({ badge: 'JyP9YGLfHqYxwH3ktm562', channels: ['web'] }).success,
    ).toBe(true);
  });
});
