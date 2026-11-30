import { VERDICT_SCOPE } from '@countersign/shared';
import { expect, test, type Page, type Route } from '@playwright/test';

const BADGE = 'JyP9YGLfHqYxwH3ktm562';
const RECEIPT_ID = 'rcpt_shop';

function cors(route: Route): Record<string, string> {
  return {
    'access-control-allow-origin': route.request().headers().origin ?? '*',
    'access-control-allow-headers': 'content-type, authorization, accept',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  };
}

function receipt(paymentRef: string | null) {
  return {
    id: RECEIPT_ID,
    offer: { title: 'Linen sample', summary: 'One metre, undyed.' },
    price: '12.00',
    currency: 'EURQ',
    termsHash: 'ab'.repeat(32),
    anchorTxHash: null,
    anchorStatus: 'pending',
    paymentRef,
    createdAt: '2026-11-30T12:00:00.000Z',
    merchant: {
      displayName: 'Ada Stall',
      country: 'NG',
      walletAccount: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
    },
    agent: { badgeId: BADGE, channels: ['web'] },
    scope: VERDICT_SCOPE,
  };
}

async function mockTrust(page: Page) {
  let paymentRef: string | null = null;
  await page.route('http://127.0.0.1:4000/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors(route) });
      return;
    }
    const url = new URL(route.request().url());
    const headers = { ...cors(route), 'content-type': 'application/json' };
    if (route.request().method() === 'POST' && url.pathname === '/receipts') {
      await route.fulfill({ status: 201, headers, body: JSON.stringify(receipt(null)) });
      return;
    }
    if (
      route.request().method() === 'POST' &&
      url.pathname === `/receipts/${RECEIPT_ID}/checkout`
    ) {
      paymentRef = 'mock-protocol-level-locks:escrow_rcpt_shop';
      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({
          ...receipt(paymentRef),
          escrow: {
            adapter: 'mock-protocol-level-locks',
            escrowId: 'escrow_rcpt_shop',
            status: 'held',
          },
          x402: {
            network: 'ccd:4221332d34e1694168c2a0c0b3fd0f27',
            asset: 'USDR',
            payTo: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
          },
        }),
      });
      return;
    }
    if (route.request().method() === 'GET' && url.pathname === `/receipts/${RECEIPT_ID}`) {
      await route.fulfill({ status: 200, headers, body: JSON.stringify(receipt(paymentRef)) });
      return;
    }
    await route.fulfill({ status: 404, headers, body: JSON.stringify({ error: 'not_mocked' }) });
  });
}

test('a buyer accepts an offer, pays, and opens the receipt', async ({ page }) => {
  await mockTrust(page);
  await page.goto('/shop');
  await expect(page.getByText('Linen sample')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the verify page' })).toBeVisible();
  await page.getByRole('button', { name: 'Accept the offer' }).click();
  await expect(page.getByRole('link', { name: 'Open the receipt' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay with the mock escrow' }).click();
  await expect(page.getByText('mock-protocol-level-locks:escrow_rcpt_shop')).toBeVisible();
  await expect(page.getByText('USDR')).toBeVisible();
  await page.getByRole('link', { name: 'Open the receipt' }).click();
  await expect(page.getByRole('heading', { name: 'Linen sample' })).toBeVisible();
  await expect(page.getByText('Ada Stall')).toBeVisible();
  await expect(page.getByText('Anchor pending.')).toBeVisible();
  await expect(
    page.getByText('Payment reference mock-protocol-level-locks:escrow_rcpt_shop'),
  ).toBeVisible();
  await expect(page.getByText(VERDICT_SCOPE)).toBeVisible();
});

test('the shop fits a phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/shop');
  await expect(page.getByRole('heading', { name: 'Ada Stall' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
