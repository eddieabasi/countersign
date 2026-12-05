'use client';

import { DEMO_OFFER, sellerOpening, sellerReceiptLine } from '@countersign/seller-agent';
import Link from 'next/link';
import { useState } from 'react';

const trust = process.env.NEXT_PUBLIC_TRUST_SERVICE_URL ?? 'http://localhost:4000';
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
const badge = process.env.NEXT_PUBLIC_DEMO_BADGE ?? 'JyP9YGLfHqYxwH3ktm562';
const stall = process.env.NEXT_PUBLIC_DEMO_STALL_NAME ?? 'Ada Stall';
const demo = process.env.NEXT_PUBLIC_ALLOW_DEMO_WALLET === '1';
const demoKey = process.env.NEXT_PUBLIC_DEMO_API_KEY ?? '';

type Paid = {
  id: string;
  paymentRef: string | null;
  x402?: { network: string; asset: string; payTo: string };
  escrow?: { adapter: string; status: string };
};

async function callTrust(path: string, body: unknown): Promise<Paid> {
  const headers = new Headers({ 'content-type': 'application/json' });
  const url = demo && demoKey ? `${trust}${path}` : `/api${path}`;
  if (demo && demoKey) headers.set('authorization', `Bearer ${demoKey}`);
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const payload = (await res.json()) as Paid & { error?: string };
  if (!res.ok) throw new Error(payload.error ?? `HTTP ${res.status}`);
  return payload;
}

export function ShopClient() {
  const verifyUrl = `${appUrl}/verify/${badge}?channel=web`;
  const [receipt, setReceipt] = useState<Paid | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    setError('');
    try {
      const created = await callTrust('/receipts', {
        buyerRef: 'shop-buyer',
        offer: { title: DEMO_OFFER.title, summary: DEMO_OFFER.summary },
        price: DEMO_OFFER.price,
        currency: DEMO_OFFER.currency,
        terms: DEMO_OFFER.terms,
      });
      setReceipt(created);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The receipt could not be created.');
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!receipt) return;
    setBusy(true);
    setError('');
    try {
      const paid = await callTrust(`/receipts/${receipt.id}/checkout`, {});
      setReceipt(paid);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout could not be recorded.');
    } finally {
      setBusy(false);
    }
  }

  const receiptUrl = receipt ? `${appUrl}/receipts/${receipt.id}` : '';

  return (
    <main className="page">
      <div className="brand">
        <Link href="/">Countersign</Link>
        <span className="muted">Reference seller</span>
      </div>
      <h1>{stall}</h1>
      <section className="card">
        <p>{sellerOpening(stall, verifyUrl)}</p>
        <p>
          <Link href={`/verify/${badge}?channel=web`}>Open the verify page</Link>
        </p>
      </section>
      {error ? <p className="alert">{error}</p> : null}
      {!receipt ? (
        <p className="row">
          <button type="button" onClick={accept} disabled={busy}>
            Accept the offer
          </button>
        </p>
      ) : (
        <section className="card">
          <p>{sellerReceiptLine(receiptUrl)}</p>
          <p>
            <Link href={`/receipts/${receipt.id}`}>Open the receipt</Link>
          </p>
          {receipt.paymentRef ? (
            <p className="ok-note">Payment reference {receipt.paymentRef}</p>
          ) : (
            <p className="row">
              <button type="button" onClick={pay} disabled={busy}>
                Pay with the mock escrow
              </button>
            </p>
          )}
          {receipt.escrow ? (
            <p className="muted">
              {receipt.escrow.adapter} is {receipt.escrow.status}. Protocol-Level Locks are not
              live.
            </p>
          ) : null}
          {receipt.x402 ? (
            <p className="muted">
              x402 asks for {receipt.x402.asset} on {receipt.x402.network}, paid to{' '}
              {receipt.x402.payTo}. The offer itself is priced in {DEMO_OFFER.currency}.
            </p>
          ) : null}
        </section>
      )}
    </main>
  );
}
