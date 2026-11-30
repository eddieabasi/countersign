import { AccountAddress } from '@concordium/web-sdk';

/** Canonical base58check form. Throws if the string is not a Concordium account. */
export function canonicalAccount(input: string): string {
  return AccountAddress.toBase58(AccountAddress.fromBase58(input.trim()));
}

/**
 * Same account, including aliases. Concordium account addresses share 29 bytes;
 * the last 3 bytes are an alias counter. `AccountAddress.equals` ignores that and
 * would reject a merchant who connected with an alias of the badge owner.
 */
export function sameAccount(a: string, b: string): boolean {
  try {
    return AccountAddress.isAlias(
      AccountAddress.fromBase58(a.trim()),
      AccountAddress.fromBase58(b.trim()),
    );
  } catch {
    return false;
  }
}
