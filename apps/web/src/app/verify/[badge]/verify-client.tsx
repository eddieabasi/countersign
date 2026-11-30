'use client';

import { VERDICT_REASON_COPY, VERDICT_SCOPE, type Verdict } from '@countersign/shared';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

const trust = process.env.NEXT_PUBLIC_TRUST_SERVICE_URL ?? 'http://localhost:4000';

export function VerifyClient() {
  const params = useParams<{ badge: string }>();
  const search = useSearchParams();
  const badge = params.badge ?? '';
  const channel = search.get('channel') ?? '';
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [report, setReport] = useState('');

  useEffect(() => {
    const url = new URL(`${trust}/verify/${encodeURIComponent(badge)}`);
    if (channel) url.searchParams.set('channel', channel);
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`The check returned HTTP ${res.status}.`);
        return (await res.json()) as Verdict;
      })
      .then((body) => {
        setVerdict(body);
        setError('');
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setError('The check could not be completed. Treat this agent as not verified.');
      });
    return () => controller.abort();
  }, [badge, channel]);

  async function onReport(event: FormEvent) {
    event.preventDefault();
    setReport('');
    const res = await fetch(`${trust}/reports`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ badge, reason }),
    });
    if (res.status === 201) {
      setReport(
        'Report received. It is open for review and does not by itself change the verdict.',
      );
      setReason('');
      return;
    }
    if (res.status === 404) {
      setReport('There is no Countersign agent for this badge to report.');
      return;
    }
    setReport('The report could not be saved.');
  }

  const verified = verdict?.status === 'VERIFIED';

  return (
    <main className="page">
      <div className="brand">
        <Link href="/">Countersign</Link>
        <span className="muted">Public check</span>
      </div>
      <h1>{verdict ? (verified ? 'Verified' : 'Not verified') : 'Checking'}</h1>
      {channel ? <p className="muted">Presented on {channel}.</p> : null}
      {error ? <p className="alert">{error}</p> : null}
      {verdict ? (
        <section className={verified ? 'ok-note' : 'alert'}>
          {verdict.merchant ? <p>{verdict.merchant.displayName}</p> : null}
          {verdict.merchant?.country ? <p>Country {verdict.merchant.country}</p> : null}
          {verdict.agent ? (
            <p>Registered channels: {verdict.agent.channels.join(', ') || 'none'}</p>
          ) : null}
          {verdict.reasons.map((item) => (
            <p key={item}>{VERDICT_REASON_COPY[item]}</p>
          ))}
          <p>{verdict.scope}</p>
        </section>
      ) : null}
      {!verdict && !error ? <p className="muted">Asking the trust service…</p> : null}
      <p className="muted">{VERDICT_SCOPE}</p>
      <form className="card" onSubmit={onReport}>
        <h2>Report this agent</h2>
        <p className="muted">
          An open report is reviewed. It does not suspend the agent on its own.
        </p>
        <label htmlFor="reason">What happened</label>
        <textarea
          id="reason"
          value={reason}
          maxLength={500}
          required
          onChange={(event) => setReason(event.target.value)}
        />
        <p className="row">
          <button type="submit" disabled={reason.trim().length === 0}>
            Send report
          </button>
        </p>
        {report ? <p>{report}</p> : null}
      </form>
    </main>
  );
}
