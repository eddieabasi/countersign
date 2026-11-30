import type { Verdict } from '@countersign/shared';
import { renderWidget, verifyEndpoint } from './render.ts';

function mount(): void {
  const script = document.currentScript;
  if (!(script instanceof HTMLScriptElement)) return;
  const badge = script.dataset['badge'] ?? '';
  const channel = script.dataset['channel'] ?? '';
  const trust = script.dataset['trust'] ?? '';
  const verifyUrl = script.dataset['verify'] ?? '';
  const host = document.createElement('div');
  host.setAttribute('data-countersign', '');
  script.insertAdjacentElement('afterend', host);
  const root = host.attachShadow({ mode: 'open' });

  if (!badge.trim() || !trust.trim()) {
    root.innerHTML = renderWidget({
      status: 'error',
      message: 'This widget is missing its badge or trust service.',
    });
    return;
  }

  root.innerHTML = renderWidget({ status: 'loading' });
  const url = verifyEndpoint(trust, badge, channel);
  fetch(url)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as Verdict;
    })
    .then((verdict) => {
      root.innerHTML = renderWidget({
        status: 'ready',
        verdict,
        ...(verifyUrl ? { verifyUrl } : {}),
      });
    })
    .catch(() => {
      root.innerHTML = renderWidget({
        status: 'error',
        message: 'The check could not be completed. Treat this agent as not verified.',
      });
    });
}

mount();
