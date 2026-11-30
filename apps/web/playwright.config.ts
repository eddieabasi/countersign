import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.pw.ts',
  timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:3000', trace: 'retain-on-failure' },
  webServer: {
    command: 'pnpm exec next dev --port 3000 --hostname 127.0.0.1',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_ALLOW_DEMO_WALLET: '1',
      NEXT_PUBLIC_DEMO_API_KEY: 'cs_test_playwright',
      NEXT_PUBLIC_DEMO_BADGE: 'JyP9YGLfHqYxwH3ktm562',
      NEXT_PUBLIC_TRUST_SERVICE_URL: 'http://127.0.0.1:4000',
      NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3000',
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
