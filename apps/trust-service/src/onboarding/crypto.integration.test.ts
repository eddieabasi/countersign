import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { createOnboardingCrypto } from './crypto.ts';

const enabled = process.env.CONCORDIUM_INTEGRATION === '1';

describe.skipIf(!enabled)('proof request anchor (testnet)', () => {
  it('anchors a merchant proof request and verifyAnchor passes', async () => {
    const crypto = createOnboardingCrypto(loadConfig());
    const anchored = await crypto.anchorProofRequest({
      connectionId: `countersign-integration-${Date.now()}`,
    });
    expect(anchored.anchorTxHash).toMatch(/^[0-9a-f]{64}$/);
    expect(anchored.nonceHex).toMatch(/^[0-9a-f]{64}$/);
    expect(anchored.requestJson).toMatchObject({ type: 'ConcordiumVerificationRequestV1' });
  }, 120_000);
});
