'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useConsoleSession, writeSession } from '@/lib/session';

export default function DonePage() {
  const router = useRouter();
  const { session, ready } = useConsoleSession();
  const [copied, setCopied] = useState('');

  useEffect(() => {
    if (ready && !session?.sessionToken) router.replace('/console');
  }, [ready, session, router]);

  if (!ready || !session?.sessionToken) return <p className="muted">Nothing issued yet.</p>;

  const issued = session.issued;

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied('');
    }
  }

  function dismissKey() {
    if (!session?.issued) return;
    writeSession({ ...session, issued: { ...session.issued, apiKey: '' } });
  }

  return (
    <main>
      <h1>Credentials</h1>
      <p className="lede">
        Give the verify link to the agent so buyers can check it. The API key is shown once and only
        its hash is stored.
      </p>
      {!issued ? (
        <div className="card">
          <p>No agent linked in this browser session.</p>
          <Link className="button" href="/console/agents/new">
            Link an agent
          </Link>
        </div>
      ) : (
        <div className="card">
          <h2>Verify link</h2>
          <p className="account" data-testid="verify-url">
            {issued.verifyUrl}
          </p>
          <button
            type="button"
            className="secondary"
            onClick={() => void copy('link', issued.verifyUrl)}
          >
            Copy link
          </button>
          <h2 style={{ marginTop: '1.5rem' }}>Widget</h2>
          <textarea data-testid="widget-snippet" readOnly value={issued.widgetSnippet} />
          <button
            type="button"
            className="secondary"
            onClick={() => void copy('widget', issued.widgetSnippet)}
          >
            Copy snippet
          </button>
          <h2 style={{ marginTop: '1.5rem' }}>API key</h2>
          {issued.apiKey ? (
            <>
              <p className="key" data-testid="api-key">
                {issued.apiKey}
              </p>
              <div className="row">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void copy('key', issued.apiKey)}
                >
                  Copy key
                </button>
                <button type="button" onClick={dismissKey}>
                  I have saved this key
                </button>
              </div>
            </>
          ) : (
            <p data-testid="key-dismissed">
              The key was dismissed from this browser. It cannot be shown again. Link a different
              badge to issue another.
            </p>
          )}
          {copied ? <p className="ok-note">Copied the {copied}.</p> : null}
        </div>
      )}
    </main>
  );
}
