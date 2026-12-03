'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { errorText, trust, type ProofRequestResponse, type ProofVerifyResponse } from '@/lib/api';
import { useConsoleSession, writeSession } from '@/lib/session';
import {
  requestBrowserPresentation,
  sendWalletConnectPresentation,
  setPresentationHandler,
} from '@/lib/wallet';

export default function VerifyPage() {
  const router = useRouter();
  const { session, ready } = useConsoleSession();
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && !session) router.replace('/console');
  }, [ready, session, router]);

  useEffect(() => {
    if (session?.merchant?.displayName) setDisplayName(session.merchant.displayName);
  }, [session?.merchant?.displayName]);

  if (!ready || !session) return <p className="muted">Loading…</p>;

  async function prove() {
    if (!session) return;
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError('Enter the name buyers should see.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const created = await trust<ProofRequestResponse>('/merchants/proof-request', {
        method: 'POST',
        body: JSON.stringify({
          walletAccount: session.walletAccount,
          connectionId: session.connectionId,
        }),
      });
      const presentation = await collectPresentation(
        session.connectionKind,
        session.connectionId,
        created.request,
      );
      const verified = await trust<ProofVerifyResponse>('/merchants/proof-verify', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: created.sessionId,
          displayName: trimmed,
          presentation,
        }),
      });
      writeSession({
        ...session,
        merchant: verified.merchant,
        sessionToken: verified.sessionToken,
      });
      router.push('/console/agents/new');
    } catch (e) {
      const text = errorText(e);
      if (text) setError(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Prove the business</h1>
      <p className="lede">
        The wallet will ask for a proof that the holder is 18 or over, and to reveal the country of
        residence. No identity document is stored. The request is anchored on Concordium testnet
        before the wallet sees it.
      </p>
      <p className="account">{session.walletAccount}</p>
      {session.merchant ? (
        <p className="ok-note">
          Already verified as {session.merchant.displayName}
          {session.merchant.country ? ` · ${session.merchant.country}` : ''}. You can link an agent,
          or prove again.
        </p>
      ) : null}
      {error ? (
        <p className="alert" role="alert" data-testid="verify-error">
          {error}
        </p>
      ) : null}
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          void prove();
        }}
      >
        <label htmlFor="display-name">Name buyers will see</label>
        <input
          id="display-name"
          data-testid="display-name"
          type="text"
          autoComplete="organization"
          maxLength={80}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          required
        />
        <div className="row" style={{ marginTop: '1rem' }}>
          <button type="submit" data-testid="prove" disabled={busy}>
            {busy ? 'Waiting for the wallet…' : 'Create proof request'}
          </button>
        </div>
      </form>
    </main>
  );
}

function collectPresentation(
  kind: 'browser' | 'walletconnect' | 'demo',
  connectionId: string,
  request: unknown,
): Promise<unknown> {
  if (kind === 'demo') return Promise.resolve({ demo: true });
  if (kind === 'browser') return requestBrowserPresentation(request);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      setPresentationHandler(null);
      reject(new Error('The wallet did not return a proof. Try the request again.'));
    }, 120_000);
    setPresentationHandler((presentation) => {
      clearTimeout(timer);
      setPresentationHandler(null);
      resolve(presentation);
    });
    sendWalletConnectPresentation(request, connectionId).catch((error: unknown) => {
      clearTimeout(timer);
      setPresentationHandler(null);
      reject(error instanceof Error ? error : new Error('WalletConnect request failed'));
    });
  });
}
