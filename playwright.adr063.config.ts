import { defineConfig, devices } from '@playwright/test';

/**
 * Isolated Playwright config for ADR-063 Phase 3 E2E specs.
 *
 * Intentionally omits `globalSetup` so tests run 100% locally against Vite
 * with deterministic network interception for `*.supabase.co` — guaranteeing
 * ZERO requests or writes to STAGING or PROD.
 */
export default defineConfig({
  testDir: './tests/e2e/flows',
  testMatch: 'adr063-whatsapp-inbox-and-config.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  expect: {
    timeout: 20_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 45_000,
  },
});
