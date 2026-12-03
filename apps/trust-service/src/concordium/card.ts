import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export type CardFetchResult =
  | { ok: true; httpStatus: number; sha256Hex: string; bytes: Uint8Array }
  | { ok: false; error: string; httpStatus?: number };

/** True for a globally routable address. Private, loopback, link-local and mapped forms are refused. */
export function isPublicAddress(address: string): boolean {
  if (address.startsWith('::ffff:')) return isPublicAddress(address.slice(7));
  const kind = isIP(address);
  if (kind === 4) {
    const [a = 0, b = 0] = address.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
    return true;
  }
  if (kind === 6) {
    const head = address.toLowerCase();
    if (head === '::1' || head === '::') return false;
    if (
      head.startsWith('fe8') ||
      head.startsWith('fe9') ||
      head.startsWith('fea') ||
      head.startsWith('feb')
    ) {
      return false;
    }
    const first = Number.parseInt(head.split(':')[0] || '0', 16);
    if (first >= 0xfc00 && first <= 0xfdff) return false;
    return true;
  }
  return false;
}

function blockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  );
}

/**
 * Fetch an Agent Card and hash the raw response bytes (what the registry's metadata_hash commits
 * to). HTTPS only, no redirects, bounded size and time. The host is resolved first and refused
 * when any address is not public, so a card URL cannot point the service at a private network.
 */
export async function fetchCardSha256(
  uri: string,
  { timeoutMs = 5_000, maxBytes = 256 * 1024 }: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<CardFetchResult> {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return { ok: false, error: 'agent_uri is not a URL' };
  }
  if (url.protocol !== 'https:') return { ok: false, error: 'agent_uri must be https' };
  if (blockedHostname(url.hostname)) return { ok: false, error: 'agent_uri host is not public' };
  if (isIP(url.hostname)) {
    if (!isPublicAddress(url.hostname)) return { ok: false, error: 'agent_uri host is not public' };
  } else if (!(await publicAddresses(url.hostname))) {
    return { ok: false, error: 'agent_uri host is not public' };
  }

  try {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, httpStatus: res.status };
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) return { ok: false, error: 'card too large', httpStatus: 200 };
    return {
      ok: true,
      httpStatus: res.status,
      bytes: buf,
      sha256Hex: createHash('sha256').update(buf).digest('hex'),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

async function publicAddresses(hostname: string): Promise<string[] | null> {
  try {
    const found = await lookup(hostname, { all: true, verbatim: true });
    if (found.length === 0 || found.some((entry) => !isPublicAddress(entry.address))) return null;
    return found.map((entry) => entry.address);
  } catch {
    return null;
  }
}
