import {
    clickMenu,
    expect,
    expectState,
    fake,
    resetAnonUsage,
    resetServer,
    selectRange,
    setUsage,
    test,
    TEST_PAGE
} from './fixtures';

test.beforeEach(async () => {
  await resetServer();
  await resetAnonUsage();
});
test.afterEach(async () => {
  await resetAnonUsage(); // the shared anonymous key must not stay exhausted for other specs
});

test('anonymous: quota exhausted → message, Sign in, no replacement', async ({ context, sw }) => {
  await setUsage(100); // way over the cap; empty userId = the caller's own anonymous key
  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  await selectRange(page, 't-input', 0, 11);

  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'error');
  await expect(page.locator('.mw-title')).toHaveText('Monthly limit reached');
  await expect(page.locator('.mw-note')).toHaveText('Sign in to increase your limits.');
  await expect(page.locator('.mw')).toHaveAttribute('data-phase', 'error');
  await expect(page.locator('.mw').getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('.mw').getByRole('button', { name: 'Retry' })).toHaveCount(0); // retrying can't help
  await expect(page.locator('#t-input')).toHaveValue('Hello world from the input field.');
});

test('signed in: the limit applies to the user, there is no Sign in offer', async ({ context, sw, loginAs }) => {
  const auth = await loginAs('quota@test.local', 'Quota User');
  await setUsage(100, auth.userEmail);
  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  await selectRange(page, 't-input', 0, 11);

  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'error');
  await expect(page.locator('.mw-title')).toHaveText('Monthly limit reached');
  await expect(page.locator('.mw-note')).toHaveCount(0);
  await expect(page.locator('.mw').getByRole('button', { name: 'Sign in' })).toHaveCount(0);
});

test('the quota can run out between two actions of one window', async ({ context, sw }) => {
  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  await setUsage(100);
  await page.locator('.mw').getByRole('button', { name: 'Shorter', exact: true }).click();
  await expectState(page, 'error');
  await expect(page.locator('.mw-title')).toHaveText('Monthly limit reached');
  // The page keeps the result of the first generation: a failed one changes nothing.
  await expect(page.locator('#t-input')).toHaveValue(fake('corporate', 'Hello world') + ' from the input field.');
});
