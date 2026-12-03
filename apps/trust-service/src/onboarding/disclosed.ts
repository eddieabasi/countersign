/**
 * Pull the only attribute merchant onboarding is allowed to keep: country of residence.
 * The raw presentation is never stored. Anything else in the blob is ignored, even if a
 * future request accidentally asks for it.
 */

const COUNTRY = /^[A-Za-z]{2}$/;

export function unwrapPresentation(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || !('verifiablePresentationJson' in raw)) return raw;
  const inner = (raw as { verifiablePresentationJson: unknown }).verifiablePresentationJson;
  if (typeof inner === 'string') {
    try {
      return JSON.parse(inner) as unknown;
    } catch {
      return raw;
    }
  }
  return inner ?? raw;
}

function asNonceHex(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const hex = value.replace(/^0x/i, '').toLowerCase();
    if (/^[0-9a-f]{64}$/.test(hex)) return hex;
    const buf = Buffer.from(value, 'base64url');
    if (buf.length === 32) return buf.toString('hex');
  }
  if (value instanceof Uint8Array && value.byteLength === 32)
    return Buffer.from(value).toString('hex');
  if (
    Array.isArray(value) &&
    value.length === 32 &&
    value.every((n) => typeof n === 'number' && n >= 0 && n <= 255)
  ) {
    return Buffer.from(value).toString('hex');
  }
  return undefined;
}

function collectNonces(value: unknown, out: string[], depth: number): void {
  if (depth > 10 || value == null) return;
  if (Array.isArray(value)) {
    for (const item of value) collectNonces(item, out, depth + 1);
    return;
  }
  if (typeof value !== 'object') return;
  const rec = value as Record<string, unknown>;
  if (rec['label'] === 'Nonce') {
    const hex = asNonceHex(rec['context']);
    if (hex) out.push(hex);
  }
  for (const item of Object.values(rec)) collectNonces(item, out, depth + 1);
}

/** True when the presentation echoes the nonce this session anchored. Missing nonce fails closed. */
export function presentationMatchesNonce(presentation: unknown, nonceHex: string): boolean {
  const want = nonceHex.toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(want)) return false;
  const found: string[] = [];
  collectNonces(unwrapPresentation(presentation), found, 0);
  return found.includes(want);
}

function rememberCountry(out: Record<string, string>, value: unknown): void {
  if (typeof value !== 'string' || !COUNTRY.test(value)) return;
  out['countryOfResidence'] = value.toUpperCase();
}

function walkDisclosed(value: unknown, out: Record<string, string>, depth: number): void {
  if (depth > 12 || value == null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) walkDisclosed(item, out, depth + 1);
    return;
  }
  const rec = value as Record<string, unknown>;
  if (rec['countryOfResidence'] != null) rememberCountry(out, rec['countryOfResidence']);
  const tag = rec['attributeTag'] ?? rec['tag'];
  if (tag === 'countryOfResidence') {
    rememberCountry(out, rec['attributeValue'] ?? rec['value']);
  }
  for (const item of Object.values(rec)) walkDisclosed(item, out, depth + 1);
}

/** Allow-listed disclosed attributes. Only `countryOfResidence` (ISO 3166-1 alpha-2) is kept. */
export function extractDisclosedAttributes(presentation: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  walkDisclosed(unwrapPresentation(presentation), out, 0);
  return out;
}
