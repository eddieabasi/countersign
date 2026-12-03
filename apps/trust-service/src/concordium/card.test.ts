import { describe, expect, it } from 'vitest';
import { fetchCardSha256, isPublicAddress } from './card.ts';

describe('card host checks', () => {
  it('accepts public addresses and refuses private ones', () => {
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    expect(isPublicAddress('1.1.1.1')).toBe(true);
    expect(isPublicAddress('10.0.0.1')).toBe(false);
    expect(isPublicAddress('127.0.0.1')).toBe(false);
    expect(isPublicAddress('169.254.169.254')).toBe(false);
    expect(isPublicAddress('172.16.0.1')).toBe(false);
    expect(isPublicAddress('192.168.1.1')).toBe(false);
    expect(isPublicAddress('100.64.0.1')).toBe(false);
    expect(isPublicAddress('::1')).toBe(false);
    expect(isPublicAddress('fe80::1')).toBe(false);
    expect(isPublicAddress('fd00::1')).toBe(false);
    expect(isPublicAddress('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicAddress('2606:4700:4700::1111')).toBe(true);
  });

  it('refuses a card URL that is not public https', async () => {
    expect(await fetchCardSha256('http://example.com/card.json')).toMatchObject({
      ok: false,
    });
    expect(await fetchCardSha256('https://127.0.0.1/card.json')).toMatchObject({
      error: 'agent_uri host is not public',
    });
    expect(await fetchCardSha256('https://localhost/card.json')).toMatchObject({
      error: 'agent_uri host is not public',
    });
  });
});
