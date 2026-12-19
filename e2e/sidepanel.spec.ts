import type {Page, Worker} from '@playwright/test';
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

const BUILTINS = ['corporate', 'conversational', 'casual', 'slang'];

const item = (panel: Page, id: string) => panel.locator(`[data-testid="mode-item"][data-mode-id="${id}"]`);
const panelIds = (panel: Page) => panel.getByTestId('mode-item').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.modeId));
const menuIds = (sw: Worker) =>
  sw
    .evaluate(() => (globalThis as any).__airephrTest.getMenu() as Promise<{ id: string }[]>)
    .then((menu) => menu.map((i) => i.id).filter((id) => id.startsWith('mode:')).map((id) => id.slice(5)));
const menuTitles = (sw: Worker) =>
  sw
    .evaluate(() => (globalThis as any).__airephrTest.getMenu() as Promise<{ id: string; title: string }[]>)
    .then((menu) => menu.filter((i) => i.id.startsWith('mode:')).map((i) => i.title));

/** Open the add form, fill it and save. */
async function addMode(panel: Page, name: string, instruction: string): Promise<void> {
  await panel.getByTestId('mode-add').click();
  await panel.getByTestId('mode-name').fill(name);
  await panel.getByTestId('mode-instruction').fill(instruction);
  await panel.getByTestId('mode-save').click();
}

test('lists the four built-in modes with the "Built-in" badge, in menu order', async ({ openPanel }) => {
  const panel = await openPanel();
  await expect(panel.getByTestId('mode-item')).toHaveCount(4);
  expect(await panelIds(panel)).toEqual(BUILTINS);
  await expect(panel.getByTestId('mode-badge')).toHaveText(['Built-in', 'Built-in', 'Built-in', 'Built-in']);
  await expect(item(panel, 'slang').getByTestId('mode-name-text')).toHaveText('Youth slang');
  await expect(item(panel, 'corporate').getByTestId('mode-reset')).toHaveCount(0); // nothing to reset
  await expect(item(panel, 'corporate').getByTestId('mode-delete')).toHaveCount(0); // built-ins can't be deleted
});

test('editing a built-in mode makes it "Customized" (menu follows); Reset restores the default', async ({ openPanel, sw }) => {
  const panel = await openPanel();

  await item(panel, 'casual').getByTestId('mode-edit').click();
  await expect(panel.getByTestId('mode-name')).toHaveValue('Casual');
  await panel.getByTestId('mode-name').fill('Chill');
  await panel.getByTestId('mode-instruction').fill('Keep it chill.');
  await panel.getByTestId('mode-save').click();

  await expect(item(panel, 'casual').getByTestId('mode-name-text')).toHaveText('Chill');
  await expect(item(panel, 'casual').getByTestId('mode-text')).toHaveText('Keep it chill.');
  await expect(item(panel, 'casual').getByTestId('mode-badge')).toHaveText('Customized');
  await expect.poll(() => menuTitles(sw)).toEqual(['Corporate', 'Conversational', 'Chill', 'Youth slang']);

  await item(panel, 'casual').getByTestId('mode-reset').click();
  await expect(item(panel, 'casual').getByTestId('mode-name-text')).toHaveText('Casual');
  await expect(item(panel, 'casual').getByTestId('mode-badge')).toHaveText('Built-in');
  await expect.poll(() => menuTitles(sw)).toEqual(['Corporate', 'Conversational', 'Casual', 'Youth slang']);
});

test('a custom mode can be added and deleted without signing in; the menu follows the panel order', async ({ openPanel, sw }) => {
  const panel = await openPanel();
  await expect(panel.getByTestId('sign-in')).toBeVisible(); // anonymous

  await addMode(panel, 'Pirate', 'Talk like a pirate.');
  await expect(panel.getByTestId('mode-item')).toHaveCount(5);
  expect(await panelIds(panel)).toEqual(['c1', ...BUILTINS]); // a new mode goes to the top
  await expect(item(panel, 'c1').getByTestId('mode-badge')).toHaveText('Custom');
  await expect(item(panel, 'c1').getByTestId('mode-text')).toHaveText('Talk like a pirate.');
  await expect.poll(() => menuIds(sw)).toEqual(['c1', ...BUILTINS]);

  await item(panel, 'c1').getByTestId('mode-delete').click();
  await expect(panel.getByTestId('mode-item')).toHaveCount(4);
  await expect.poll(() => menuIds(sw)).toEqual(BUILTINS);
});

test('a new custom mode is usable at once: its description and id reach the server', async ({ context, openPanel, sw }) => {
  const panel = await openPanel();
  await addMode(panel, 'Pirate', 'Talk like a pirate.');
  await expect.poll(() => menuIds(sw)).toContain('c1');

  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  const selected = await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:c1');
  await expectState(page, 'done');
  await expect(page.locator('#t-input')).toHaveValue(fake('c1', selected) + ' from the input field.');
});

test('reorder with the arrows: panel order = menu order, survives a reload', async ({ openPanel, sw }) => {
  const panel = await openPanel();
  await addMode(panel, 'Pirate', 'Talk like a pirate.');

  await expect(item(panel, 'c1').getByTestId('mode-up')).toBeDisabled();
  await expect(item(panel, 'slang').getByTestId('mode-down')).toBeDisabled();

  await item(panel, 'c1').getByTestId('mode-down').click(); // below Corporate
  await item(panel, 'c1').getByTestId('mode-down').click(); // below Conversational
  await item(panel, 'corporate').getByTestId('mode-down').click(); // below Conversational

  const expected = ['conversational', 'corporate', 'c1', 'casual', 'slang'];
  await expect.poll(() => panelIds(panel)).toEqual(expected);
  await expect.poll(() => menuIds(sw)).toEqual(expected);

  await panel.reload();
  await expect(panel.getByTestId('mode-item')).toHaveCount(5);
  expect(await panelIds(panel)).toEqual(expected);
});

test('"Add mode" sits above the list; its form opens there and the new mode lands on top', async ({ openPanel }) => {
  const panel = await openPanel();
  const y = async (testId: string) => (await panel.getByTestId(testId).boundingBox())!.y;
  expect(await y('mode-add')).toBeLessThan(await y('modes-list'));

  await panel.getByTestId('mode-add').click();
  await expect(panel.getByTestId('mode-add')).toHaveCount(0);
  expect(await y('mode-name')).toBeLessThan(await y('modes-list')); // the form is above the first mode
  await panel.getByTestId('mode-name').fill('Pirate');
  await panel.getByTestId('mode-instruction').fill('Talk like a pirate.');
  await panel.getByTestId('mode-save').click();

  await expect(panel.getByTestId('mode-add')).toBeVisible();
  expect(await panelIds(panel)).toEqual(['c1', ...BUILTINS]);
  await expect(panel.getByTestId('mode-item').first().getByTestId('mode-name-text')).toHaveText('Pirate');
});

test('at 10 custom modes "Add mode" is disabled', async ({ openPanel, sw }) => {
  const custom = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i + 1}`, { name: `Mode ${i + 1}`, instruction: 'x' }]));
  await sw.evaluate((c) => chrome.storage.local.set({ modes: { custom: c } }), custom);

  const panel = await openPanel();
  await expect(panel.getByTestId('mode-item')).toHaveCount(14);
  await expect(panel.getByTestId('mode-add')).toBeDisabled();
  await expect(panel.getByText('Up to 10 custom modes').last()).toBeVisible();

  await item(panel, 'c10').getByTestId('mode-delete').click(); // one place frees up
  await expect(panel.getByTestId('mode-add')).toBeEnabled();
});

test('Save is disabled over 300 characters of the style description and for an empty name', async ({ openPanel }) => {
  const panel = await openPanel();
  await panel.getByTestId('mode-add').click();
  const save = panel.getByTestId('mode-save');
  await expect(save).toBeDisabled(); // blank form

  await panel.getByTestId('mode-name').fill('Long one');
  await panel.getByTestId('mode-instruction').fill('x'.repeat(301));
  await expect(panel.getByTestId('instruction-counter')).toHaveText('301 / 300');
  await expect(panel.getByTestId('instruction-counter')).toHaveClass(/is-over/);
  await expect(save).toBeDisabled();

  await panel.getByTestId('mode-instruction').fill('x'.repeat(300));
  await expect(panel.getByTestId('instruction-counter')).toHaveText('300 / 300');
  await expect(save).toBeEnabled();

  await panel.getByTestId('mode-name').fill('y'.repeat(41));
  await expect(panel.getByTestId('name-counter')).toHaveText('41 / 40');
  await expect(save).toBeDisabled();
  await panel.getByTestId('mode-name').fill('   ');
  await expect(save).toBeDisabled();
});

test('Cancel discards the form; Enter in the name field saves a valid one', async ({ openPanel }) => {
  const panel = await openPanel();
  await panel.getByTestId('mode-add').click();
  await panel.getByTestId('mode-name').fill('Nope');
  await panel.getByTestId('mode-instruction').fill('Not saved.');
  await panel.getByTestId('mode-cancel').click();
  await expect(panel.getByTestId('mode-item')).toHaveCount(4);
  await expect(panel.getByTestId('mode-name')).toHaveCount(0);

  await panel.getByTestId('mode-add').click();
  await panel.getByTestId('mode-instruction').fill('Via the keyboard.');
  await panel.getByTestId('mode-name').fill('Keys');
  await panel.getByTestId('mode-name').press('Enter');
  await expect(panel.getByTestId('mode-item')).toHaveCount(5);
});

test('changes made in one panel appear in another one', async ({ openPanel }) => {
  const first = await openPanel();
  const second = await openPanel();
  await addMode(first, 'Pirate', 'Talk like a pirate.');
  await expect(second.getByTestId('mode-item')).toHaveCount(5);
});

test('the chosen output language is sent with the request', async ({ context, openPanel, sw }) => {
  const panel = await openPanel();
  await panel.getByTestId('lang-select').selectOption('de');
  await expect.poll(async () => (await sw.evaluate(() => (globalThis as any).__airephrTest.getState())).prefs.lang).toBe('de');

  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  const selected = await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');
  await expect(page.locator('#t-input')).toHaveValue(fake('corporate', selected, 'de') + ' from the input field.');
});

test('the usage bar updates after a rephrase', async ({ context, openPanel, sw }) => {
  const panel = await openPanel();
  await expect(panel.getByTestId('usage-text')).toHaveText('0% used');
  await setUsage(0.5); // the panel does not know yet; the next finished rephrase makes it refresh

  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  await expect(panel.getByTestId('usage-text')).not.toHaveText('0% used');
  await expect(panel.getByTestId('usage-text')).toHaveText(/^\d+% used$/);
});
