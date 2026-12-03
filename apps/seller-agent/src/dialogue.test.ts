import { describe, expect, it } from 'vitest';
import { DEMO_OFFER, sellerOpening, sellerReceiptLine } from './dialogue.ts';

describe('seller dialogue', () => {
  it('shares the verify link and the offer before payment', () => {
    const text = sellerOpening('Ada Stall', 'https://countersign.example/verify/badge?channel=web');
    expect(text).toContain(DEMO_OFFER.title);
    expect(text).toContain('12.00 EURQ');
    expect(text).toContain('https://countersign.example/verify/badge?channel=web');
    expect(sellerReceiptLine('https://countersign.example/receipts/rcpt_1')).toContain('rcpt_1');
  });
});
