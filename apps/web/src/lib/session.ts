'use client';

import { useEffect, useState } from 'react';

const KEY = 'countersign.console';

export type ConnectionKind = 'browser' | 'walletconnect' | 'demo';

export type ConsoleSession = {
  walletAccount: string;
  connectionKind: ConnectionKind;
  connectionId: string;
  merchant?: {
    id: string;
    displayName: string;
    country?: string;
    verifiedAt: string;
  };
  sessionToken?: string;
  issued?: {
    verifyUrl: string;
    widgetSnippet: string;
    apiKey: string;
    badgeId: string;
    channels: string[];
  };
};

export function readSession(): ConsoleSession | null {
  if (typeof window === 'undefined') return null;
  const raw = sessionStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ConsoleSession;
    if (!parsed.walletAccount || !parsed.connectionId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSession(session: ConsoleSession): void {
  sessionStorage.setItem(KEY, JSON.stringify(session));
  window.dispatchEvent(new Event('countersign-session'));
}

export function clearSession(): void {
  sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event('countersign-session'));
}

export function useConsoleSession(): { session: ConsoleSession | null; ready: boolean } {
  const [session, setSession] = useState<ConsoleSession | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const pull = () => setSession(readSession());
    pull();
    setReady(true);
    window.addEventListener('countersign-session', pull);
    return () => window.removeEventListener('countersign-session', pull);
  }, []);
  return { session, ready };
}
