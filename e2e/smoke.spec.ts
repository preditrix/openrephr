import {expect, resetAnonUsage, resetServer, test} from './fixtures';

// Pinned by the `key` in manifest.json (private key in .keys/, gitignored) — the OAuth redirect URI depends on it.
const EXT_ID = 'ngogbjggpbjicjadpeekenjcphifdhdl';

test.beforeEach(async () => {
  await resetServer();
  await resetAnonUsage();
});

test('extension loads with the pinned id and the test hooks', async ({ sw, extId }) => {
  expect(extId).toBe(EXT_ID);

  const manifest = await sw.evaluate(() => chrome.runtime.getManifest());
  expect(manifest.name).toMatch(/^!TEST\//);
  expect(manifest.manifest_version).toBe(3);

  const state = await sw.evaluate(() => (globalThis as any).__airephrTest.getState());
  expect(state.prefs).toEqual({ lang: 'auto', prov: 'openai', theme: 'system' });
});

test('side panel renders for an anonymous user', async ({ openPanel }) => {
  const panel = await openPanel();

  await expect(panel.getByRole('heading', { name: 'OpenRephR' })).toBeVisible();
  await expect(panel.getByTestId('sign-in')).toBeVisible();
  await expect(panel.getByTestId('usage-text')).toHaveText('0% used');
  await expect(panel.getByText('Sign in to increase your limits')).toBeVisible();

  const lang = panel.getByTestId('lang-select');
  await expect(lang).toHaveValue('auto');
  await expect(lang.locator('option')).toHaveCount(55); // 'auto' + 54 languages
  await expect(lang.locator('option').first()).toHaveText('Same as source');
  await expect(panel.getByTestId('prov-select')).toHaveValue('openai');
});

test('language and theme persist through bg storage', async ({ openPanel, sw }) => {
  const panel = await openPanel();

  await panel.getByTestId('lang-select').selectOption('de');
  await panel.getByTestId('theme-dark').click();
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'dark');

  await expect
    .poll(async () => (await sw.evaluate(() => (globalThis as any).__airephrTest.getState())).prefs)
    .toMatchObject({ lang: 'de', theme: 'dark' });

  await panel.reload();
  await expect(panel.getByTestId('lang-select')).toHaveValue('de');
  await expect(panel.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('signed-in user: account card, sign-out, quota follows the session', async ({ openPanel, loginAs, sw }) => {
  const panel = await openPanel();
  await expect(panel.getByTestId('sign-in')).toBeVisible();

  await loginAs('e2e@test.local', 'E2E User'); // storage.onChanged updates the open panel
  await expect(panel.getByTestId('user-name')).toHaveText('E2E User');
  await expect(panel.getByTestId('sign-in')).toHaveCount(0);
  await expect(panel.getByText('Sign in to increase your limits')).toHaveCount(0);
  await expect(panel.getByTestId('usage-text')).toHaveText('0% used');

  await panel.getByTestId('sign-out').click();
  await expect(panel.getByTestId('sign-in')).toBeVisible();
  await expect
    .poll(async () => (await sw.evaluate(() => (globalThis as any).__airephrTest.getState())).prefs.auth)
    .toBeUndefined();
});

test('test harness page exposes window.harness (dev/test builds only)', async ({ context, extId, loginAs }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/test-harness.html`);
  await expect(page.locator('#status')).toHaveText('harness ready');

  await loginAs('harness@test.local', 'Harness');
  const state = await page.evaluate(() => (window as any).harness.getState());
  expect(state.prefs.auth.userEmail).toBe('harness@test.local');

  await page.evaluate(() => (window as any).harness.setAuth(null));
  const after = await page.evaluate(() => (window as any).harness.getState());
  expect(after.prefs.auth).toBeUndefined();
});
