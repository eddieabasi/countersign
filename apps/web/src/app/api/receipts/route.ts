import { NextResponse } from 'next/server';

const trust =
  process.env.TRUST_SERVICE_URL ??
  process.env.NEXT_PUBLIC_TRUST_SERVICE_URL ??
  'http://localhost:4000';

async function forward(path: string, body: unknown) {
  const key = process.env.SELLER_API_KEY;
  if (!key) return NextResponse.json({ error: 'seller_unconfigured' }, { status: 503 });
  const res = await fetch(`${trust}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
    },
    body: JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  return new NextResponse(text || '{}', {
    status: res.status,
    headers: { 'content-type': 'application/json' },
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as unknown;
  return forward('/receipts', body);
}
