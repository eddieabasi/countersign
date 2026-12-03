import { describe, expect, it } from 'vitest';
import { CONCORDIUM_MAINNET_CAIP2, CONCORDIUM_TESTNET_CAIP2 } from '@x402/concordium';
import { x402Requirement } from './x402.ts';

describe('x402 requirement', () => {
  it('names testnet and the SDK default stablecoin', () => {
    const requirement = x402Requirement({
      receiptId: 'rcpt_1',
      price: '12.00',
      currency: 'EURQ',
      payTo: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
    });
    expect(requirement.network).toBe(CONCORDIUM_TESTNET_CAIP2);
    expect(requirement.network).not.toBe(CONCORDIUM_MAINNET_CAIP2);
    expect(requirement.asset).toBe('USDR');
    expect(requirement.commercialCurrency).toBe('EURQ');
    expect(requirement.payTo.startsWith('3')).toBe(true);
  });
});
