import type {
  LinkAgentResponse,
  ProofRequestResponse,
  ProofVerifyResponse,
  RegistryPreview,
} from '@countersign/shared';

const base = process.env.NEXT_PUBLIC_TRUST_SERVICE_URL ?? 'http://localhost:4000';

export class TrustError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: { error?: string; detail?: string; reasons?: string[] },
  ) {
    super(message);
  }
}

export async function trust<T>(
  path: string,
  init: RequestInit & { token?: string } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('accept', 'application/json');
  if (init.body) headers.set('content-type', 'application/json');
  if (init.token) headers.set('authorization', `Bearer ${init.token}`);
  const res = await fetch(`${base}${path}`, { ...init, headers });
  const text = await res.text();
  let data: { error?: string; detail?: string } = {};
  if (text) {
    try {
      data = JSON.parse(text) as typeof data;
    } catch {
      data = { error: text.slice(0, 200) };
    }
  }
  if (!res.ok) {
    throw new TrustError(data.error ?? `HTTP ${res.status}`, res.status, data);
  }
  return data as T;
}

export function errorText(error: unknown): string {
  if (error instanceof TrustError) {
    return error.body.detail ? `${error.message}: ${error.body.detail}` : error.message;
  }
  if (error instanceof Error && error.name === 'AbortError') return '';
  return error instanceof Error ? error.message : 'Something went wrong';
}

export type { LinkAgentResponse, ProofRequestResponse, ProofVerifyResponse, RegistryPreview };
