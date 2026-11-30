import { VERDICT_SCOPE } from '@countersign/shared';
import { expect, test, type Page, type Route } from '@playwright/test';

const BADGE = 'JyP9YGLfHqYxwH3ktm562';

function cors(route: Route): Record<string, string> {
  return {
    'access-control-allow-origin': route.request().headers().origin ?? '*',
    'access-control-allow-headers': 'content-type, authorization, accept',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  };
}

function verdict(status: 'VERIFIED' | 'NOT_VERIFIED', reasons: string[]) {
  return {
    status,
    reasons,
    merchant: {
      displayName: 'Ada Stall',
      country: 'NG',
      verifiedAt: '2026-11-20T08:00:00.000Z',
    },
    agent: {
      badgeId: BADGE,
      channels: ['web'],
      activeSince: '2026-11-21T09:00:00.000Z',
    },
    checkedAt: '2026-11-30T12:00:00.000Z',
    scope: VERDICT_SCOPE,
  };
}

async function mockVerify(page: Page, body: unknown, reports: number[] = [201]) {
  await page.route('http://127.0.0.1:4000/**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors(route) });
      return;
    }
    const headers = { ...cors(route), 'content-type': 'application/json' };
    if (route.request().method() === 'POST' && url.pathname === '/reports') {
      const status = reports.shift() ?? 201;
      await route.fulfill({
        status,
        headers,
        body: JSON.stringify(
          status === 201 ? { id: 'report-1', status: 'open' } : { error: 'not_found' },
        ),
      });
      return;
    }
    await route.fulfill({ status: 200, headers, body: JSON.stringify(body) });
  });
}

test('a buyer sees the verified business and files a report', async ({ page }) => {
  await mockVerify(page, verdict('VERIFIED', []));
  await page.goto(`/verify/${BADGE}?channel=web`);
  await expect(page.getByRole('heading', { name: 'Verified', exact: true })).toBeVisible();
  await expect(page.getByText('Ada Stall')).toBeVisible();
  await expect(page.getByText('Presented on web.')).toBeVisible();
  await expect(page.getByText(VERDICT_SCOPE).first()).toBeVisible();
  await page.getByLabel('What happened').fill('The agent asked me to pay off-platform.');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText('Report received.')).toBeVisible();
});

test('a copied badge on an unregistered channel is not verified', async ({ page }) => {
  await mockVerify(page, verdict('NOT_VERIFIED', ['channel_mismatch']));
  await page.goto(`/verify/${BADGE}?channel=whatsapp`);
  await expect(page.getByRole('heading', { name: 'Not verified', exact: true })).toBeVisible();
  await expect(page.getByText('channel the business did not register')).toBeVisible();
  await expect(page.getByText('Registered channels: web')).toBeVisible();
});

test('the embeddable widget renders the verdict inside its shadow tree', async ({ page }) => {
  await mockVerify(page, verdict('NOT_VERIFIED', ['channel_mismatch']));
  await page.setContent(
    `<body><script src="http://127.0.0.1:3000/widget.js" data-badge="${BADGE}" data-channel="whatsapp" data-trust="http://127.0.0.1:4000" data-verify="http://127.0.0.1:3000/verify/${BADGE}?channel=whatsapp" async></script></body>`,
    { waitUntil: 'networkidle' },
  );
  await expect(page.getByText('Not verified')).toBeVisible();
  await expect(page.getByText('Ada Stall')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the full check' })).toHaveAttribute(
    'href',
    `http://127.0.0.1:3000/verify/${BADGE}?channel=whatsapp`,
  );
});

test('the verify page fits a phone width', async ({ page }) => {
  await mockVerify(page, verdict('VERIFIED', []));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/verify/${BADGE}`);
  await expect(page.getByRole('heading', { name: 'Verified', exact: true })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
