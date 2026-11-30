'use client';

import { VERDICT_SCOPE } from '@countersign/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

const trust = process.env.NEXT_PUBLIC_TRUST_SERVICE_URL ?? 'http://localhost:4000';

type Receipt = {
  id: string;
  offer: { title: string; summary?: string };
  price: string;
  currency: string;
  termsHash: string;
  anchorTxHash: string | null;
  anchorStatus: 'anchored' | 'pending';
  paymentRef: string | null;
  merchant?: { displayName: string; country?: string };
  agent?: { badgeId: string; channels: string[] };
  scope: string;
};

export function ReceiptClient() {
  const params = useParams<{ id: string }>();
  const id = params.id ?? '';
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${trust}/receipts/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as Receipt;
      })
      .then((body) => {
        setReceipt(body);
        setError('');
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setError('This receipt could not be loaded.');
      });
    return () => controller.abort();
  }, [id]);

  return (
    <main className="page">
      <div className="brand">
        <Link href="/">Countersign</Link>
        <span className="muted">Trust Receipt</span>
      </div>
      <h1>{receipt?.offer.title ?? 'Receipt'}</h1>
      {error ? <p className="alert">{error}</p> : null}
      {!receipt && !error ? <p className="muted">Loading the receipt…</p> : null}
      {receipt ? (
        <section className="card">
          <p>{receipt.merchant?.displayName}</p>
          {receipt.merchant?.country ? <p>Country {receipt.merchant.country}</p> : null}
          <p>
            {receipt.price} {receipt.currency}
          </p>
          {receipt.offer.summary ? <p>{receipt.offer.summary}</p> : null}
          <p>Terms hash {receipt.termsHash}</p>
          <p>
            {receipt.anchorStatus === 'anchored'
              ? `Anchored ${receipt.anchorTxHash}`
              : 'Anchor pending. The chain write has not completed.'}
          </p>
          <p>
            {receipt.paymentRef ? `Payment reference ${receipt.paymentRef}` : 'No payment yet.'}
          </p>
          {receipt.agent ? (
            <p>
              <Link href={`/verify/${receipt.agent.badgeId}?channel=web`}>
                Verify {receipt.agent.badgeId}
              </Link>
            </p>
          ) : null}
          <p className="muted">{receipt.scope || VERDICT_SCOPE}</p>
        </section>
      ) : null}
    </main>
  );
}
