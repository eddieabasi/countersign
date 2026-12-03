import { VERDICT_REASON_COPY } from '@countersign/shared/reason-copy';
import { VERDICT_SCOPE } from '@countersign/shared/scope';
import type { Verdict } from '@countersign/shared';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

const STYLES = `
:host { display: block; }
.cs {
  font: 14px/1.45 system-ui, sans-serif;
  color: #1c1915;
  background: #fffdf8;
  border: 1px solid #e3d9c8;
  border-radius: 12px;
  padding: 12px 14px;
  max-width: 28rem;
  display: block;
}
.cs strong { font-weight: 650; }
.cs .ok { color: #0c6b4d; }
.cs .bad { color: #8d2b2b; }
.cs p { margin: 0.35rem 0 0; }
.cs .scope { color: #6d655c; font-size: 12px; }
.cs a { color: #0c6b4d; }
`;

export type WidgetView =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; verdict: Verdict; verifyUrl?: string };

export function renderWidget(view: WidgetView): string {
  const body =
    view.status === 'loading'
      ? '<p>Checking this agent…</p>'
      : view.status === 'error'
        ? `<p class="bad">${escapeHtml(view.message)}</p><p class="scope">${escapeHtml(VERDICT_SCOPE)}</p>`
        : readyBody(view.verdict, view.verifyUrl);
  return `<style>${STYLES}</style><div class="cs">${body}</div>`;
}

function readyBody(verdict: Verdict, verifyUrl: string | undefined): string {
  const verified = verdict.status === 'VERIFIED';
  const title = verified ? 'Verified business' : 'Not verified';
  const klass = verified ? 'ok' : 'bad';
  const name = verdict.merchant?.displayName;
  const reasons = verdict.reasons
    .map((reason) => `<p>${escapeHtml(VERDICT_REASON_COPY[reason] ?? reason)}</p>`)
    .join('');
  const channels = verdict.agent?.channels?.length
    ? `<p>Registered channels: ${escapeHtml(verdict.agent.channels.join(', '))}</p>`
    : '';
  const link = verifyUrl ? `<p><a href="${escapeHtml(verifyUrl)}">Open the full check</a></p>` : '';
  return (
    `<strong class="${klass}">${title}</strong>` +
    (name ? `<p>${escapeHtml(name)}</p>` : '') +
    reasons +
    channels +
    `<p class="scope">${escapeHtml(VERDICT_SCOPE)}</p>` +
    link
  );
}

export function verifyEndpoint(trustServiceUrl: string, badge: string, channel: string): string {
  const base = trustServiceUrl.replace(/\/$/, '');
  const url = new URL(`${base}/verify/${encodeURIComponent(badge)}`);
  if (channel.trim()) url.searchParams.set('channel', channel.trim());
  return url.toString();
}
