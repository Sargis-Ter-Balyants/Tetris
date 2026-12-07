import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.ARCADE_URL ?? 'http://127.0.0.1:48173/';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 30_000,
  workers: 2,
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: process.env.ARCADE_URL
    ? undefined
    : {
        command: 'npm run dev -- --host 127.0.0.1 --port 48173 --strictPort',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
      },
  projects: [
    {
      name: 'desktop-chromium',
      testMatch: 'desktop.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'touch-chromium', testMatch: 'mobile.spec.ts', use: { ...devices['Pixel 7'] } },
    {
      name: 'touch-webkit',
      testMatch: 'mobile.spec.ts',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'webkit' },
    },
  ],
});
