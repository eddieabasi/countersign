'use client';

import {
  AGENT_CHANNELS,
  AGENT_CHANNEL_LABELS,
  type AgentChannel,
  type RegistryPreview,
} from '@countersign/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { errorText, trust, type LinkAgentResponse } from '@/lib/api';
import { useConsoleSession, writeSession } from '@/lib/session';

export default function LinkAgentPage() {
  const router = useRouter();
  const { session, ready } = useConsoleSession();
  const [badge, setBadge] = useState('');
  const [channels, setChannels] = useState<AgentChannel[]>(['web']);
  const [preview, setPreview] = useState<RegistryPreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session) return;
    const trimmed = badge.trim();
    if (trimmed.length < 8) {
      setPreview(null);
      return;
    }
    const ac = new AbortController();
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ badge: trimmed, wallet: session.walletAccount });
      trust<RegistryPreview>(`/registry/agents?${params.toString()}`, { signal: ac.signal })
        .then((next) => {
          setPreview(next);
          setError('');
        })
        .catch((e: unknown) => {
          if (ac.signal.aborted) return;
          const text = errorText(e);
          if (text) setError(text);
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [badge, session]);

  useEffect(() => {
    if (!ready) return;
    if (!session) router.replace('/console');
    else if (!session.sessionToken) router.replace('/console/verify');
  }, [ready, session, router]);

  if (!ready || !session?.sessionToken) {
    return <p className="muted">Verify the business before linking an agent.</p>;
  }

  function toggle(channel: AgentChannel) {
    setChannels((current) =>
      current.includes(channel)
        ? current.filter((item) => item !== channel)
        : [...current, channel],
    );
  }

  async function link() {
    if (!session?.sessionToken || !preview?.readyToLink) return;
    setBusy(true);
    setError('');
    try {
      const issued = await trust<LinkAgentResponse>('/agents', {
        method: 'POST',
        token: session.sessionToken,
        body: JSON.stringify({ badge: badge.trim(), channels }),
      });
      writeSession({
        ...session,
        issued: {
          verifyUrl: issued.verifyUrl,
          widgetSnippet: issued.widgetSnippet,
          apiKey: issued.apiKey,
          badgeId: issued.agent.badgeId,
          channels: issued.agent.channels,
        },
      });
      router.push('/console/done');
    } catch (e) {
      const text = errorText(e);
      if (text) setError(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Link the agent</h1>
      <p className="lede">
        Paste the Verified by Concordium badge. Countersign checks that it is active, that the card
        hash matches the chain, and that the on-chain owner is this wallet. Then choose the channels
        the agent actually runs on. A copy on any other channel will not verify.
      </p>
      {error ? (
        <p className="alert" role="alert" data-testid="link-error">
          {error}
        </p>
      ) : null}
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          void link();
        }}
      >
        <label htmlFor="badge">Badge</label>
        <input
          id="badge"
          data-testid="badge"
          type="text"
          value={badge}
          onChange={(event) => setBadge(event.target.value)}
          placeholder="JyP9…"
          autoComplete="off"
          spellCheck={false}
          required
        />
        {preview ? (
          <ul className="checks" data-testid="registry-checks">
            {preview.checks.map((item) => (
              <li key={item.id}>
                <span className={item.ok ? 'mark pass' : 'mark fail'}>
                  {item.ok ? 'Pass' : 'Fail'}
                </span>
                <span>
                  {item.id}: {item.detail}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Registry checks appear here as you paste a badge.</p>
        )}
        <fieldset>
          <legend>Channels</legend>
          {AGENT_CHANNELS.map((channel) => (
            <label key={channel} className="choice">
              <input
                type="checkbox"
                data-testid={`channel-${channel}`}
                checked={channels.includes(channel)}
                onChange={() => toggle(channel)}
              />
              {AGENT_CHANNEL_LABELS[channel]}
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          data-testid="link-agent"
          disabled={busy || !preview?.readyToLink || channels.length === 0}
        >
          {busy ? 'Linking…' : 'Link agent'}
        </button>
      </form>
    </main>
  );
}
