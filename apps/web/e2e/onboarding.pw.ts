import { expect, test, type Page, type Route } from '@playwright/test';

const BADGE = 'JyP9YGLfHqYxwH3ktm562';
const API_KEY = 'cs_test_playwright_key';
const VERIFY_URL = `http://127.0.0.1:3000/verify/${BADGE}`;

function cors(route: Route): Record<string, string> {
  return {
    'access-control-allow-origin': route.request().headers().origin ?? 'http://127.0.0.1:3000',
    'access-control-allow-headers': 'content-type, authorization, accept',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  };
}

async function mockTrust(page: Page, verifyStatus: number) {
  await page.route('http://127.0.0.1:4000/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors(route) });
      return;
    }
    const headers = { ...cors(route), 'content-type': 'application/json' };
    if (method === 'POST' && url.pathname === '/merchants/proof-request') {
      await route.fulfill({
        status: 201,
        headers,
        body: JSON.stringify({
          sessionId: '00000000-0000-4000-8000-000000000001',
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          request: { type: 'ConcordiumVerificationRequestV1' },
        }),
      });
      return;
    }
    if (method === 'POST' && url.pathname === '/merchants/proof-verify') {
      if (verifyStatus !== 200) {
        await route.fulfill({
          status: verifyStatus,
          headers,
          body: JSON.stringify({ error: 'presentation_rejected' }),
        });
        return;
      }
      const payload = route.request().postDataJSON() as { displayName: string };
      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({
          merchant: {
            id: 'merchant-1',
            displayName: payload.displayName,
            walletAccount: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
            country: 'NG',
            verifiedAt: new Date().toISOString(),
            verificationMethod: 'individual',
          },
          sessionToken: 'cs_sess_playwright',
        }),
      });
      return;
    }
    if (method === 'GET' && url.pathname === '/registry/agents') {
      const badge = url.searchParams.get('badge') ?? '';
      const ready = badge === BADGE;
      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({
          badge: ready ? BADGE : undefined,
          readyToLink: ready,
          reasons: ready ? [] : ['invalid_badge'],
          checks: [
            {
              id: 'badge',
              ok: ready,
              detail: ready ? BADGE : 'not a CIS-2 token address',
            },
          ],
        }),
      });
      return;
    }
    if (method === 'POST' && url.pathname === '/agents') {
      await route.fulfill({
        status: 201,
        headers,
        body: JSON.stringify({
          agent: {
            id: 'agent-1',
            badgeId: BADGE,
            channels: ['web'],
            status: 'active',
            agentCardUri: 'https://cards.example/a.json',
            createdAt: new Date().toISOString(),
          },
          verifyUrl: VERIFY_URL,
          widgetSnippet: `<script src="http://127.0.0.1:3000/widget.js" data-badge="${BADGE}" data-channels="web" async></script>`,
          apiKey: API_KEY,
        }),
      });
      return;
    }
    await route.fulfill({ status: 404, headers, body: JSON.stringify({ error: 'not_mocked' }) });
  });
}

test('merchant walks from demo wallet to issued credentials', async ({ page }) => {
  await mockTrust(page, 200);
  await page.goto('/console');
  await page.getByTestId('demo-wallet').click();
  await expect(page.getByTestId('connected-account')).toContainText('3TX4');
  await page.getByTestId('continue-proof').click();
  await expect(page.getByRole('heading', { name: 'Prove the business' })).toBeVisible();
  await page.getByTestId('display-name').fill('Ada Stall');
  await page.getByTestId('prove').click();
  await expect(page.getByRole('heading', { name: 'Link the agent' })).toBeVisible();

  await page.getByTestId('badge').fill('not-a-badge');
  await expect(page.getByTestId('registry-checks')).toContainText('Fail');
  await expect(page.getByTestId('link-agent')).toBeDisabled();

  await page.getByTestId('badge').fill(BADGE);
  await expect(page.getByTestId('registry-checks')).toContainText('Pass');
  await expect(page.getByTestId('channel-web')).toBeChecked();
  await page.getByTestId('link-agent').click();

  await expect(page.getByTestId('verify-url')).toHaveText(VERIFY_URL);
  await expect(page.getByTestId('widget-snippet')).toHaveValue(new RegExp(BADGE));
  await expect(page.getByTestId('api-key')).toHaveText(API_KEY);

  await page.getByRole('button', { name: 'I have saved this key' }).click();
  await expect(page.getByTestId('key-dismissed')).toBeVisible();
  await expect(page.getByTestId('api-key')).toHaveCount(0);
});

test('a rejected proof stays on the verify step', async ({ page }) => {
  await mockTrust(page, 422);
  await page.goto('/console');
  await page.getByTestId('demo-wallet').click();
  await page.getByTestId('continue-proof').click();
  await page.getByTestId('display-name').fill('Ada Stall');
  await page.getByTestId('prove').click();
  await expect(page.getByTestId('verify-error')).toContainText('presentation_rejected');
  await expect(page).toHaveURL(/\/console\/verify$/);
});

test('the console fits a phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/console');
  await expect(page.getByRole('heading', { name: 'Connect a wallet' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
