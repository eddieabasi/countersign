import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VERDICT_SCOPE } from '@countersign/shared';
import { escapeHtml, renderWidget, verifyEndpoint } from './render.ts';

const verdict = {
  status: 'NOT_VERIFIED' as const,
  reasons: ['channel_mismatch' as const],
  merchant: { displayName: 'Ada <Stall>', verifiedAt: '2026-11-20T08:00:00.000Z' },
  agent: {
    badgeId: 'JyP9YGLfHqYxwH3ktm562',
    channels: ['web'],
    activeSince: '2026-11-21T09:00:00.000Z',
  },
  checkedAt: '2026-11-30T12:00:00.000Z',
  scope: VERDICT_SCOPE,
};

describe('widget render', () => {
  it('escapes merchant text and names the presenting-channel failure', () => {
    const html = renderWidget({
      status: 'ready',
      verdict,
      verifyUrl: 'https://app.example/verify/x',
    });
    expect(html).toContain('Not verified');
    expect(html).toContain('Ada &lt;Stall&gt;');
    expect(html).not.toContain('Ada <Stall>');
    expect(html).toContain('channel the business did not register');
    expect(html).toContain('Registered channels: web');
    expect(html).toContain(VERDICT_SCOPE);
    expect(html).toContain('https://app.example/verify/x');
  });

  it('builds a verify URL that binds the presenting channel', () => {
    expect(verifyEndpoint('https://trust.example/', 'JyP9YGLfHqYxwH3ktm562', 'whatsapp')).toBe(
      'https://trust.example/verify/JyP9YGLfHqYxwH3ktm562?channel=whatsapp',
    );
  });

  it('escapes quotes', () => {
    expect(escapeHtml(`"'&`)).toBe('&quot;&#39;&amp;');
  });

  it('ships the same check inside the file the console tells merchants to embed', () => {
    const shipped = readFileSync(
      resolve(import.meta.dirname, '../../../apps/web/public/widget.js'),
      'utf8',
    );
    expect(shipped).toContain('channel the business did not register');
    expect(shipped).toContain(VERDICT_SCOPE);
    expect(shipped).toContain('data-countersign');
  });
});
