import {
    clickAction,
    clickMenu,
    expect,
    expectState,
    fake,
    miniHost,
    resetAnonUsage,
    resetServer,
    selectRange,
    test,
    TEST_PAGE
} from './fixtures';

test.beforeEach(async () => {
  await resetServer();
  await resetAnonUsage();
});

test('the toolbar button rephrases the selection with the first mode when none was used yet', async ({ context, sw }) => {
  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  const selected = await selectRange(page, 't-textarea', 0, 30);

  expect(await clickAction(sw)).toBe(true);
  await expectState(page, 'done');
  await expect(page.locator('#t-textarea')).toHaveValue(fake('corporate', selected) + ' Second sentence for selections.');
});

test('the toolbar button reuses the mode of the last menu click', async ({ context, sw }) => {
  const first = await context.newPage();
  await first.goto(TEST_PAGE);
  await selectRange(first, 't-textarea', 0, 30);
  await clickMenu(sw, 'mode:slang');
  await expectState(first, 'done');
  await first.close();

  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  const selected = await selectRange(page, 't-textarea', 0, 30);
  expect(await clickAction(sw)).toBe(true);
  await expectState(page, 'done');
  await expect(page.locator('#t-textarea')).toHaveValue(fake('slang', selected) + ' Second sentence for selections.');
});

test('the toolbar button without a selection only opens the panel: no window, no request', async ({ context, sw }) => {
  const page = await context.newPage();
  await page.goto(TEST_PAGE);

  expect(await clickAction(sw)).toBe(false);
  await expect(miniHost(page)).toHaveCount(0);
});
