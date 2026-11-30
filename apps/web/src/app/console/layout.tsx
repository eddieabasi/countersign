'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import '@concordium/verification-web-ui/styles';
import { accountFromWalletConnect, handleWalletConnectEvent } from '@/lib/wallet';
import { readSession, writeSession } from '@/lib/session';

const STEPS = [
  { href: '/console', label: '1 Connect', match: (path: string) => path === '/console' },
  {
    href: '/console/verify',
    label: '2 Prove',
    match: (path: string) => path.startsWith('/console/verify'),
  },
  {
    href: '/console/agents/new',
    label: '3 Link agent',
    match: (path: string) => path.startsWith('/console/agents'),
  },
  {
    href: '/console/done',
    label: '4 Credentials',
    match: (path: string) => path.startsWith('/console/done'),
  },
];

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  const path = usePathname();

  useEffect(() => {
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; data?: unknown }>).detail;
      if (!detail?.type) return;
      if (detail.type === 'session_approved') {
        const data = detail.data as { topic?: string; accounts?: string[] } | undefined;
        const account = accountFromWalletConnect(data?.accounts ?? []);
        if (!account || !data?.topic) return;
        const current = readSession();
        writeSession({
          walletAccount: account,
          connectionKind: 'walletconnect',
          connectionId: data.topic,
          ...(current?.merchant ? { merchant: current.merchant } : {}),
          ...(current?.sessionToken ? { sessionToken: current.sessionToken } : {}),
          ...(current?.issued ? { issued: current.issued } : {}),
        });
      }
      handleWalletConnectEvent(detail);
    };
    window.addEventListener('verification-web-ui-event', onEvent);
    return () => window.removeEventListener('verification-web-ui-event', onEvent);
  }, []);

  return (
    <div className="shell">
      <div className="brand">
        <Link href="/">Countersign</Link>
        <span className="muted">Merchant console · testnet</span>
      </div>
      <ol className="steps">
        {STEPS.map((step) => (
          <li key={step.href} aria-current={step.match(path) ? 'step' : undefined}>
            <Link href={step.href}>{step.label}</Link>
          </li>
        ))}
      </ol>
      {children}
    </div>
  );
}
