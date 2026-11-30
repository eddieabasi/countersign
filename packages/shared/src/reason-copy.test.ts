import { describe, expect, it } from 'vitest';
import { VERDICT_REASON_COPY } from './reason-copy.ts';
import { VERDICT_REASONS } from './verdict.ts';

describe('verdict reason copy', () => {
  it('has a buyer-facing sentence for every reason', () => {
    for (const reason of VERDICT_REASONS) {
      expect(VERDICT_REASON_COPY[reason].length).toBeGreaterThan(10);
    }
  });
});
