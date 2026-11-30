import { NextResponse } from 'next/server';

const trust =
  process.env.TRUST_SERVICE_URL ??
  process.env.NEXT_PUBLIC_TRUST_SERVICE_URL ??
  'http://localhost:4000';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const key = process.env.SELLER_API_KEY;
  if (!key) return NextResponse.json({ error: 'seller_unconfigured' }, { status: 503 });
  const { id } = await context.params;
  const res = await fetch(`${trust}/receipts/${encodeURIComponent(id)}/checkout`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${key}`,
    },
    body: '{}',
  });
  const text = await res.text();
  return new NextResponse(text || '{}', {
    status: res.status,
    headers: { 'content-type': 'application/json' },
  });
}
