import {defineConfig} from '@playwright/test';

// E2E runs against dist-e2e/ (APP_ENV=test → API http://localhost:8083) and rsrv's test
// environment (rsrv/test-e2e.env: SQLite + fake LLM + /_/dev/* endpoints). `npm run test:e2e` builds first.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1, // one shared rsrv test DB; each spec resets it in beforeEach
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: 'cargo run -- --env-file test-e2e.env',
    cwd: './rsrv',
    url: 'http://127.0.0.1:8083/_/health',
    reuseExistingServer: true,
    timeout: 600_000, // a cold cargo build takes minutes
  },
});
