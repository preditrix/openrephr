import {
    clickMenu,
    expect,
    expectState,
    fake,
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

const getMenu = (sw: import('@playwright/test').Worker) =>
  sw.evaluate(() => (globalThis as any).__airephrTest.getMenu() as Promise<{ id: string; title: string; parentId?: string; type?: string }[]>);

const setModes = (sw: import('@playwright/test').Worker, modes: unknown) =>
  sw.evaluate((m) => chrome.storage.local.set({ modes: m }), modes);

test('the menu has the 4 built-in modes and "Open settings…"', async ({ sw }) => {
  const menu = await getMenu(sw);
  expect(menu.map((i) => [i.id, i.title, i.parentId ?? null, i.type ?? null])).toEqual([
    ['airephr', 'Rephrase with AI OpenRephR', null, null],
    ['mode:corporate', 'Corporate', 'airephr', null],
    ['mode:conversational', 'Conversational', 'airephr', null],
    ['mode:casual', 'Casual', 'airephr', null],
    ['mode:slang', 'Youth slang', 'airephr', null],
    ['airephr-separator', '', 'airephr', 'separator'],
    ['open-settings', 'Open settings…', 'airephr', null],
  ]);
});

test('the menu follows the local modes: custom mode, override, order', async ({ sw }) => {
  await setModes(sw, {
    order: ['c1', 'slang', 'corporate'], // the rest keeps its natural order at the end
    overrides: { casual: { name: 'Chill', instruction: 'Keep it chill.' } },
    custom: { c1: { name: 'Pirate', instruction: 'Talk like a pirate.' } },
  });

  await expect
    .poll(async () => (await getMenu(sw)).filter((i) => i.id.startsWith('mode:')).map((i) => `${i.id}=${i.title}`))
    .toEqual(['mode:c1=Pirate', 'mode:slang=Youth slang', 'mode:corporate=Corporate', 'mode:conversational=Conversational', 'mode:casual=Chill']);
});

test('invalid stored modes fall back to the built-ins', async ({ sw }) => {
  await setModes(sw, {
    overrides: { corporate: { name: 'Too long', instruction: 'x'.repeat(301) }, slang: { name: '', instruction: 'empty name' } },
    custom: { c1: { name: 'No instruction', instruction: '   ' }, bad: { name: 'Bad id', instruction: 'ok' } },
  });
  await expect
    .poll(async () => (await getMenu(sw)).filter((i) => i.id.startsWith('mode:')).map((i) => i.title))
    .toEqual(['Corporate', 'Conversational', 'Casual', 'Youth slang']);

  await setModes(sw, 'garbage');
  await expect.poll(async () => (await getMenu(sw)).length).toBe(7);
});

test('a custom mode sends its own style description and id', async ({ context, sw }) => {
  await setModes(sw, { custom: { c7: { name: 'Pirate', instruction: 'Talk like a pirate.' } } });
  await expect.poll(async () => (await getMenu(sw)).some((i) => i.id === 'mode:c7')).toBe(true);

  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  const selected = await selectRange(page, 't-textarea', 0, 30);
  await clickMenu(sw, 'mode:c7');
  await expectState(page, 'done');
  // the fake backend tags its output with the modeId label that the extension sent
  await expect(page.locator('#t-textarea')).toHaveValue(fake('c7', selected) + ' Second sentence for selections.');
});
