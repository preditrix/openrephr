import {defineConfig} from 'vitest/config';

// Unit tests live next to the code (src/**/*.test.ts). The Playwright specs in e2e/ are not Vitest's.
export default defineConfig({
  define: { 'process.env.APP_ENV': JSON.stringify('test') }, // the same build-time constant webpack injects
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node', // classes are DOM-free by design (CLAUDE.md → Code design); DOM paths are covered by e2e
    setupFiles: ['src/testing/i18n-setup.ts'], // chrome.i18n over _locales/en/messages.json
  },
});
