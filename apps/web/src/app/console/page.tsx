'use client';

import Link from 'next/link';
import { useState } from 'react';
import { clearSession, useConsoleSession, writeSession } from '@/lib/session';
import { DEMO_ACCOUNT, connectBrowserWallet, openWalletConnect } from '@/lib/wallet';
import { errorText } from '@/lib/api';

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? '';
const demoAllowed = process.env.NEXT_PUBLIC_ALLOW_DEMO_WALLET === '1';

export default function ConnectPage() {
  const { session, ready } = useConsoleSession();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onBrowser() {
    setError('');
    setBusy(true);
    try {
      const connected = await connectBrowserWallet();
      writeSession({
        walletAccount: connected.account,
        connectionKind: 'browser',
        connectionId: connected.connectionId,
      });
    } catch (e) {
      setError(
        errorText(e) || 'Browser Wallet is not available. Install the extension and reload.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function onPhone() {
    setError('');
    setBusy(true);
    try {
      await openWalletConnect(projectId);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function onDemo() {
    writeSession({
      walletAccount: DEMO_ACCOUNT,
      connectionKind: 'demo',
      connectionId: `demo-${crypto.randomUUID()}`,
    });
  }

  return (
    <main>
      <h1>Connect a wallet</h1>
      <p className="lede">
        The merchant signs in their own wallet. Countersign never sees the key. The next step asks
        for a proof of age and the country of residence, and nothing else.
      </p>
      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}
      <div className="card">
        <div className="row">
          <button type="button" onClick={onBrowser} disabled={busy}>
            Concordium Browser Wallet
          </button>
          <button
            type="button"
            className="secondary"
            onClick={onPhone}
            disabled={busy || !projectId}
          >
            Phone via WalletConnect
          </button>
          {demoAllowed ? (
            <button type="button" className="secondary" data-testid="demo-wallet" onClick={onDemo}>
              Demo account
            </button>
          ) : null}
        </div>
        {!projectId ? (
          <p className="muted">
            WalletConnect needs <code>NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID</code> from Reown.
            Browser Wallet does not.
          </p>
        ) : null}
        {demoAllowed ? (
          <p className="muted">
            The demo account does not produce a Concordium proof. A real trust service rejects it.
            It is here so the console can be clicked through without a wallet.
          </p>
        ) : null}
      </div>
      {ready && session ? (
        <div className="card">
          <p className="muted">Connected {session.connectionKind}</p>
          <p className="account" data-testid="connected-account">
            {session.walletAccount}
          </p>
          <div className="row">
            <Link className="button" href="/console/verify" data-testid="continue-proof">
              Continue to proof
            </Link>
            <button type="button" className="secondary" onClick={clearSession}>
              Disconnect
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
