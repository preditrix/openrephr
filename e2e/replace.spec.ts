import type {Page} from '@playwright/test';
import {
    clickMenu,
    expect,
    expectState,
    fake,
    miniButton,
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

const open = async (context: import('@playwright/test').BrowserContext): Promise<Page> => {
  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  return page;
};

// Each target: id, selected range, full original text.
const FIELDS = [
  { id: 't-input', start: 0, end: 11, original: 'Hello world from the input field.' },
  { id: 't-textarea', start: 0, end: 30, original: 'Hello world from the textarea. Second sentence for selections.' },
  { id: 't-controlled', start: 6, end: 11, original: 'Hello world from the controlled input.' },
] as const;

for (const f of FIELDS) {
  test(`replaces the selection in #${f.id}`, async ({ context, sw }) => {
    const page = await open(context);
    const selected = await selectRange(page, f.id, f.start, f.end);

    await clickMenu(sw, 'mode:corporate');
    await expectState(page, 'done');

    await expect(page.locator(`#${f.id}`)).toHaveValue(f.original.slice(0, f.start) + fake('corporate', selected) + f.original.slice(f.end));
  });
}

test('the controlled input keeps its state in sync', async ({ context, sw }) => {
  const page = await open(context);
  const selected = await selectRange(page, 't-controlled', 0, 5);
  await clickMenu(sw, 'mode:casual');
  await expectState(page, 'done');

  const expected = fake('casual', selected) + ' world from the controlled input.';
  await expect(page.locator('#controlled-state')).toHaveText(JSON.stringify(expected)); // React-style state, not just the DOM
});

test('one Ctrl+Z restores the original text in a textarea', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-textarea', 0, 30);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');
  await expect(page.locator('#t-textarea')).not.toHaveValue(FIELDS[1].original);

  await page.locator('#t-textarea').focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('#t-textarea')).toHaveValue(FIELDS[1].original);
});

test('replaces the selection in a contenteditable', async ({ context, sw }) => {
  const page = await open(context);
  const selected = await selectRange(page, 't-ce', 0, 11);
  await clickMenu(sw, 'mode:conversational');
  await expectState(page, 'done');

  await expect(page.locator('#t-ce')).toHaveText(fake('conversational', selected) + ' from the contenteditable div.');
});

test('the result streams into the field while it is generated; Undo puts the original back', async ({ context, sw }) => {
  const page = await open(context);
  const original = 'Hello __SLOW__ one two three four';
  await page.locator('#t-input').fill(original);
  const selected = await selectRange(page, 't-input', 0, original.length);
  const final = fake('corporate', selected);

  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'generating');
  // Words arrive every 500 ms: a draft is on the page before the result is complete.
  await expect.poll(() => page.locator('#t-input').inputValue()).toMatch(/^\[corporate\|auto\|-\]/);
  expect(await page.locator('#t-input').inputValue()).not.toBe(final);
  await expect(page.locator('.mw-text')).toHaveCount(0); // no result area in the compact window
  await expect(miniButton(page, 'Stop')).toBeVisible();

  await expectState(page, 'done');
  await expect(page.locator('#t-input')).toHaveValue(final);
  await expect(miniButton(page, 'Copy')).toHaveCount(0);

  await miniButton(page, 'Undo').click();
  await expectState(page, 'done');
  await expect(page.locator('#t-input')).toHaveValue(original);
});

test('regular page text is never rewritten: the result is shown with Copy', async ({ context, sw }) => {
  const page = await open(context);
  const paragraph = await page.locator('#t-para').innerText();
  const selected = await selectRange(page, 't-para', 0, 11);
  await clickMenu(sw, 'mode:slang');

  await expectState(page, 'copy-only');
  await expect(page.locator('.mw-text')).toHaveText(fake('slang', selected));
  await expect(page.locator('.mw')).toContainText('regular page text'); // not the canvas-editor reason
  await expect(page.locator('.mw')).not.toContainText('canvas editor');
  await expect(miniButton(page, 'Undo')).toBeDisabled();
  await expect(miniButton(page, 'Copy')).toBeVisible();
  await expect(page.locator('.mw-note').getByRole('button', { name: 'Copy result' })).toBeVisible(); // the same action at the end of the reason

  await expect(page.locator('#t-para span[data-airephr]')).toHaveCount(0); // the page DOM is untouched
  await expect(page.locator('#t-para')).toHaveText(paragraph);
});

test('replaces the selection in a same-origin iframe', async ({ context, sw }) => {
  const page = await open(context);
  const frame = page.frame({ url: /frame\.html/ })!;
  const selected = await selectRange(frame, 'frame-input', 0, 11);

  await clickMenu(sw, 'mode:corporate'); // no frameId: broadcast, only the frame with a selection reacts
  await expectState(frame, 'done');
  await expect(frame.locator('#frame-input')).toHaveValue(fake('corporate', selected) + ' from the iframe field.');
  await expect(miniHost(page)).toHaveCount(0); // the top frame stayed silent
});

test('a readonly field is not touched: the result is shown with Copy', async ({ context, sw }) => {
  const page = await open(context);
  const selected = await selectRange(page, 't-readonly', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'copy-only'); // the first draft is refused: the window shows the result
  await expect(miniButton(page, 'Undo')).toBeDisabled();

  await expect(page.locator('#t-readonly')).toHaveValue('Hello world from the readonly field.');
  await expect(page.locator('.mw-text')).toHaveText(fake('corporate', selected));
  await expect(page.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
});

test('a canvas editor has no accessible selection: copy-only with Chrome\'s selectionText', async ({ context, sw }) => {
  const page = await open(context);
  // Chrome supplies selectionText even where the DOM has no selection; frameId 0 = the top frame.
  await clickMenu(sw, 'mode:corporate', { frameId: 0, selectionText: 'Hello world from the canvas editor.' });
  await expectState(page, 'copy-only'); // nothing reachable: the page can't be written, only Copy
  await expect(page.locator('.mw-text')).toHaveText(fake('corporate', 'Hello world from the canvas editor.'));
  await expect(miniButton(page, 'Copy')).toBeVisible();
});

test('text edited while generating is never overwritten: the rest of the result goes to the window', async ({ context, sw }) => {
  const page = await open(context);
  await page.locator('#t-textarea').fill('__SLOW__ one two three four');
  await selectRange(page, 't-textarea', 0, 27);

  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'generating');
  await expect.poll(() => page.locator('#t-textarea').inputValue()).toMatch(/^\[corporate/); // the first draft is in
  await page.locator('#t-textarea').fill('I typed something else');

  await expectState(page, 'copy-only'); // the next draft is refused, the stream finishes into the window
  await expect(page.locator('#t-textarea')).toHaveValue('I typed something else');
  await expect(page.locator('.mw-text')).toHaveText(fake('corporate', '__SLOW__ one two three four'));
  await expect(miniButton(page, 'Undo')).toBeDisabled();
});

test('Stop closes the window and puts the original text back', async ({ context, sw }) => {
  const page = await open(context);
  await page.locator('#t-textarea').fill('__SLOW__ one two three four');
  await selectRange(page, 't-textarea', 0, 27);

  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'generating');
  await expect.poll(() => page.locator('#t-textarea').inputValue()).toMatch(/^\[corporate/); // part of the result is already in the field
  await page.getByRole('button', { name: 'Stop' }).click();

  await expect(miniHost(page)).toHaveCount(0);
  await expect(page.locator('#t-textarea')).toHaveValue('__SLOW__ one two three four');
});

test('a stream error shows a message and puts the original text back', async ({ context, sw }) => {
  const page = await open(context);
  await page.locator('#t-textarea').fill('boom __FAIL__ boom');
  await selectRange(page, 't-textarea', 0, 18);

  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'error');
  await expect(page.locator('.mw-title')).toHaveText('Service temporarily unavailable');
  await expect(page.locator('#t-textarea')).toHaveValue('boom __FAIL__ boom');
});

test('a selection over 5000 characters is rejected in the UI', async ({ context, sw }) => {
  const page = await open(context);
  await page.locator('#t-textarea').fill('x'.repeat(5001));
  await selectRange(page, 't-textarea', 0, 5001);

  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'error');
  await expect(page.locator('.mw-title')).toHaveText('Selection is too long (max 5000 chars)');
});

test('the window closes on Escape', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  await page.keyboard.press('Escape');
  await expect(miniHost(page)).toHaveCount(0);
});
