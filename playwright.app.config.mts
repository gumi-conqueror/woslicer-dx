import { defineConfig } from '@playwright/test';
import { UI_PROFILES, UI_VIEWPORT } from './scripts/ui-profiles.mjs';
import { TEST_DEADLINE_MS } from './scripts/test-deadline.mjs';

/** Browser verification of the Vue lane; native Tauri UI profiles remain separate. */
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  timeout: TEST_DEADLINE_MS,
  // Run independent files concurrently within each isolated profile.
  workers: 2,
  fullyParallel: false,
  outputDir: `test-artifacts/app-ui/${Date.now()}`,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    locale: 'en-US',
    baseURL: 'http://127.0.0.1:4184',
    // A saved language: the tests start like a later start, without the first-start question.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://127.0.0.1:4184',
          localStorage: [{ name: 'woslicer.language', value: 'en' }],
        },
      ],
    },
    trace: 'retain-on-failure',
  },
  projects: UI_PROFILES.map((profile) => ({
    name: profile.name,
    use: { viewport: UI_VIEWPORT, deviceScaleFactor: profile.dpr },
  })),
  webServer: {
    command: 'node scripts/serve-static.mjs dist/app --port 4184 --no-open',
    url: 'http://127.0.0.1:4184',
    reuseExistingServer: false,
    timeout: 10_000,
  },
});
