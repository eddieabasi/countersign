/**
 * Protocol-Level Locks are not live on testnet. This adapter records a hold and never moves funds.
 * The name stays in the payment reference so a receipt cannot be mistaken for real escrow.
 */
export class MockProtocolLevelLocks {
  readonly name = 'mock-protocol-level-locks' as const;
  readonly holds = new Map<string, { receiptId: string; price: string; currency: string }>();

  hold(input: { receiptId: string; price: string; currency: string }): {
    adapter: 'mock-protocol-level-locks';
    escrowId: string;
    status: 'held';
  } {
    const escrowId = `escrow_${input.receiptId}`;
    this.holds.set(escrowId, input);
    return { adapter: this.name, escrowId, status: 'held' };
  }
}

export function mockPaymentRef(escrowId: string): string {
  return `mock-protocol-level-locks:${escrowId}`;
}
