import { describe, expect, it } from 'vitest';
import { AccountAddress } from '@concordium/web-sdk';
import { canonicalAccount, sameAccount } from './accounts.ts';

const OWNER = '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU';

describe('account comparison', () => {
  it('canonicalises a valid account and rejects junk', () => {
    expect(canonicalAccount(`  ${OWNER}  `)).toBe(OWNER);
    expect(() => canonicalAccount('not-an-account')).toThrow();
  });

  it('treats an alias as the same account and a different account as not', () => {
    const alias = AccountAddress.toBase58(
      AccountAddress.getAlias(AccountAddress.fromBase58(OWNER), 7),
    );
    expect(alias).not.toBe(OWNER);
    expect(sameAccount(OWNER, alias)).toBe(true);
    expect(sameAccount(OWNER, '3k3MRAXGqgS8b6FCa2MjX5adcowmf1LhEnd8xfHT4J7Jnse3k4')).toBe(false);
    expect(sameAccount(OWNER, 'nope')).toBe(false);
  });
});
