import { createHash, randomBytes, randomUUID } from 'node:crypto';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function mintSecret(prefix: 'cs_sess' | 'cs_test'): {
  token: string;
  hash: string;
  prefix: string;
} {
  const token = `${prefix}_${randomBytes(32).toString('base64url')}`;
  return { token, hash: sha256Hex(token), prefix: token.slice(0, 16) };
}

export function newId(): string {
  return randomUUID();
}
