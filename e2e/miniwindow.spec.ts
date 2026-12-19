import type {BrowserContext, Page} from '@playwright/test';
import {
    API,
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

const open = async (context: BrowserContext): Promise<Page> => {
  const page = await context.newPage();
  await page.goto(TEST_PAGE);
  return page;
};

/** Current text of a test-page target (field value or element text). */
const textOf = (page: Page, id: string): Promise<string> =>
  page.locator(`#${id}`).evaluate((el) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : (el.textContent ?? '')));

const button = (page: Page, name: string) => page.locator('.mw').getByRole('button', { name, exact: true });

// Every kind of target the replacement engine handles (editable places only: regular page text is
// never rewritten, see the next test): the result streams straight into them.
const TARGETS = [
  { id: 't-input', original: 'Hello world from the input field.' },
  { id: 't-textarea', original: 'Hello world from the textarea. Second sentence for selections.' },
  { id: 't-ce', original: 'Hello world from the contenteditable div.' },
] as const;
const SELECTED = 'Hello world'; // [0, 11) in every target

for (const t of TARGETS) {
  test(`#${t.id}: Shorter, Longer, Retry, Mode, Undo and Redo work in place on the tracked result`, async ({ context, sw }) => {
    const page = await open(context);
    const rest = t.original.slice(SELECTED.length);
    const pageIs = (text: string) => expect.poll(() => textOf(page, t.id)).toBe(text);
    await selectRange(page, t.id, 0, SELECTED.length);

    // The result goes straight into the page; the window has no result area of its own.
    await clickMenu(sw, 'mode:corporate');
    const first = fake('corporate', SELECTED);
    await pageIs(first + rest);
    await expectState(page, 'done');
    await expect(page.locator('.mw-text')).toHaveCount(0);

    // Shorter: the *current result* is sent with adjust=shorter and replaces the previous one.
    await button(page, 'Shorter').click();
    const shorter = fake('corporate', first, 'auto', 'shorter');
    await pageIs(shorter + rest);

    // Longer works on the already adjusted result.
    await expectState(page, 'done');
    await button(page, 'Longer').click();
    const longer = fake('corporate', shorter, 'auto', 'longer');
    await pageIs(longer + rest);

    // Retry starts again from the *original* with the same mode.
    await expectState(page, 'done');
    await button(page, 'Retry').click();
    const retried = fake('corporate', SELECTED, 'auto', 'retry');
    await pageIs(retried + rest);

    // Mode ▾: the original with another mode (no adjust, no retry).
    await expectState(page, 'done');
    await button(page, 'Mode: Corporate').click();
    await page.locator('.mw').getByRole('menuitemradio', { name: 'Casual' }).click();
    const casual = fake('casual', SELECTED);
    await pageIs(casual + rest);
    await expectState(page, 'done');

    // Undo walks back through every variant down to the original (Undo disabled there)…
    await expect(button(page, 'Redo')).toBeDisabled();
    for (const v of [retried, longer, shorter, first]) {
      await button(page, 'Undo').click();
      await pageIs(v + rest);
    }
    await button(page, 'Undo').click();
    await pageIs(t.original);
    await expect(button(page, 'Undo')).toBeDisabled();

    // …Redo goes forward again to the newest one (Redo disabled there)…
    for (const v of [first, shorter, longer, retried, casual]) {
      await button(page, 'Redo').click();
      await pageIs(v + rest);
    }
    await expect(button(page, 'Redo')).toBeDisabled();

    // …and a new generation after Undo drops what Undo left.
    await button(page, 'Undo').click();
    await pageIs(retried + rest);
    await button(page, 'Shorter').click(); // on what is on the page
    await pageIs(fake('casual', retried, 'auto', 'shorter') + rest);
    await expectState(page, 'done');
    await expect(button(page, 'Redo')).toBeDisabled();
  });
}

test('#t-para: plain page text only gets results with Copy; Shorter and Mode work, the page stays untouched', async ({ context, sw }) => {
  const page = await open(context);
  const original = await page.locator('#t-para').innerText();
  await selectRange(page, 't-para', 0, SELECTED.length);

  await clickMenu(sw, 'mode:corporate');
  const first = fake('corporate', SELECTED);
  await expectState(page, 'copy-only');
  await expect(page.locator('.mw-text')).toHaveText(first);

  await button(page, 'Shorter').click();
  await expect(page.locator('.mw-text')).toHaveText(fake('corporate', first, 'auto', 'shorter'));
  await expectState(page, 'copy-only');

  await button(page, 'Mode: Corporate').click();
  await page.locator('.mw').getByRole('menuitemradio', { name: 'Casual' }).click();
  await expect(page.locator('.mw-text')).toHaveText(fake('casual', SELECTED));

  await expect(page.locator('#t-para')).toHaveText(original);
  await expect(page.locator('#t-para span[data-airephr]')).toHaveCount(0);
});

test('the controlled input stays in sync through every action', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-controlled', 6, 11); // "world"
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  await button(page, 'Shorter').click();
  const shorter = fake('corporate', fake('corporate', 'world'), 'auto', 'shorter');
  const expected = 'Hello ' + shorter + ' from the controlled input.';
  await expect(page.locator('#controlled-state')).toHaveText(JSON.stringify(expected));

  await button(page, 'Undo').click();
  await button(page, 'Undo').click();
  await expect(page.locator('#controlled-state')).toHaveText(JSON.stringify('Hello world from the controlled input.'));
});

test('the gear in the header opens the side panel (asks bg, with the click as the user gesture)', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');
  // The native panel can't be observed: record the call bg makes instead.
  await sw.evaluate(() => {
    (globalThis as any).__opened = [];
    (chrome.sidePanel as any).open = (o: unknown) => ((globalThis as any).__opened.push(o), Promise.resolve());
  });

  const gear = page.locator('.mw-head').getByRole('button', { name: 'Open settings', exact: true });
  await expect(gear).toHaveAttribute('title', 'Open settings');
  const [g, x] = [(await gear.boundingBox())!, (await page.locator('.mw-head').getByRole('button', { name: 'Close' }).boundingBox())!];
  expect(g.x).toBeLessThan(x.x); // right before ×

  await gear.click();
  await expect.poll(() => sw.evaluate(() => (globalThis as any).__opened.length)).toBe(1);
  await expectState(page, 'done'); // the window stays
});

test('the header starts with the small extension logo, left of the title, without making the header taller', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-para', 0, 11); // plain text: the full window
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'copy-only');

  const logo = (await page.locator('.mw-head .mw-logo').boundingBox())!;
  const title = (await page.locator('.mw-title').boundingBox())!;
  const head = (await page.locator('.mw-head').boundingBox())!;
  expect(logo.width).toBe(16);
  expect(logo.x).toBeLessThan(title.x); // top-left corner
  expect(head.height).toBeLessThanOrEqual(title.height + 4); // the title text sets the header's height, not the logo
});

test('Shorter, Longer, Retry, Undo and Redo are icon buttons with a tooltip', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  for (const name of ['Shorter', 'Longer', 'Retry', 'Undo', 'Redo']) {
    const b = button(page, name);
    await expect(b).toHaveAttribute('title', name);
    await expect(b).toHaveText(''); // no visible label, just the glyph
    await expect(b.locator('svg')).toBeVisible();
  }
});

test('the window with a result can be resized: the result fills the new height, and it never gets smaller than its minimum', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-para', 0, 11); // plain text: the full window
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'copy-only');

  const win = page.locator('.mw');
  const text = page.locator('.mw-text');
  await expect(win).toHaveCSS('resize', 'both'); // the native bottom-right handle
  const before = (await text.boundingBox())!.height;

  // What dragging the handle does: the browser writes an inline size.
  await win.evaluate((el) => Object.assign(el.style, { width: '520px', height: '420px' }));
  await expect.poll(async () => (await text.boundingBox())!.height).toBeGreaterThan(before + 150);

  await win.evaluate((el) => Object.assign(el.style, { width: '10px', height: '10px' }));
  const box = (await win.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(300);
  expect(box.height).toBeGreaterThanOrEqual(110);
  await expect(page.locator('.mw-actions')).toBeVisible();
});

test('the in-place window is one compact row: no result area, no Copy, controls in this order', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  const win = page.locator('.mw');
  await expect(win).toHaveClass(/inline/);
  await expect(win).toHaveCSS('resize', 'none');
  await expect(page.locator('.mw-text')).toHaveCount(0);
  await expect(page.locator('.mw-note')).toHaveCount(0);
  await expect(button(page, 'Copy')).toHaveCount(0);

  const names = await win
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => ({ name: e.getAttribute('aria-label'), x: e.getBoundingClientRect().x })).sort((a, b) => a.x - b.x).map((e) => e.name)); // left to right
  expect(names).toEqual(['Shorter', 'Longer', 'Retry', 'Mode: Corporate', 'Language: Same as source', 'Undo', 'Redo', 'Open settings', 'Close']);

  // One row: every control sits on the same line, and the window is about as tall as a button.
  const centers = await win.getByRole('button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)));
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
  expect((await win.boundingBox())!.height).toBeLessThan(50);
  expect((await win.boundingBox())!.width).toBeLessThan(460);
});

test('the language button saves the choice, rephrases in that language and the side panel follows', async ({ context, sw, openPanel }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  const langButton = button(page, 'Language: Same as source');
  await expect(langButton.locator('.mw-mode-label')).toHaveText('Auto');
  await langButton.click();
  await page.locator('.mw').getByRole('menuitemradio', { name: 'Deutsch' }).click();

  const rest = ' from the input field.';
  await expect(page.locator('#t-input')).toHaveValue(fake('corporate', SELECTED, 'de') + rest); // the original, in the new language
  await expect(button(page, 'Language: Deutsch').locator('.mw-mode-label')).toHaveText('DE');

  await button(page, 'Retry').click(); // later generations keep it
  await expect(page.locator('#t-input')).toHaveValue(fake('corporate', SELECTED, 'de', 'retry') + rest);

  const panel = await openPanel();
  await expect(panel.getByTestId('lang-select')).toHaveValue('de');
});

test('the mode button shows the current mode: first word + ellipsis for longer names, the full name on hover', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:slang'); // "Youth slang"
  await expectState(page, 'done');

  const modeButton = button(page, 'Mode: Youth slang');
  await expect(modeButton.locator('.mw-mode-label')).toHaveText('Youth…');
  await expect(modeButton).toHaveAttribute('title', 'Youth slang');

  await modeButton.click();
  await page.locator('.mw').getByRole('menuitemradio', { name: 'Casual' }).click();
  await expect(page.locator('#t-input')).toHaveValue(fake('casual', SELECTED) + ' from the input field.');
  await expect(button(page, 'Mode: Casual').locator('.mw-mode-label')).toHaveText('Casual');
});

test('the mode menu lists the modes in order and marks the current one', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:conversational');
  await expectState(page, 'done');

  await button(page, 'Mode: Conversational').click();
  const items = page.locator('.mw').getByRole('menuitemradio');
  await expect(items).toHaveText(['Corporate', 'Conversational', 'Casual', 'Youth slang']);
  await expect(items.nth(1)).toHaveAttribute('aria-checked', 'true');
});

test('one Ctrl+Z after Shorter goes back to the previous result in a textarea', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-textarea', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');
  await button(page, 'Shorter').click();
  const shorter = fake('corporate', fake('corporate', SELECTED), 'auto', 'shorter');
  const rest = ' from the textarea. Second sentence for selections.';
  await expect(page.locator('#t-textarea')).toHaveValue(shorter + rest);
  await expectState(page, 'done');

  await page.locator('#t-textarea').focus();
  await page.keyboard.press('Control+z');
  await expect(page.locator('#t-textarea')).toHaveValue(fake('corporate', SELECTED) + rest);
});

/** Put the caret `offset` characters into a field or an editor (its text may span several nodes after our writes). */
const caretAt = (page: Page, id: string, offset: number) =>
  page.locator(`#${id}`).evaluate((el, offset) => {
    if (el instanceof HTMLTextAreaElement) return el.setSelectionRange(offset, offset);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = (node as Text).length;
      if (offset <= length) return window.getSelection()!.collapse(node, offset);
      offset -= length;
    }
  }, offset);

// The user clicks into our result and types at its end; the window stays, the edit is a variant of its
// own and what Retry rephrases.
for (const t of [TARGETS[1], TARGETS[2]]) {
  test(`#${t.id}: a click into the result keeps the window; a typed edit is rephrased by Retry and is an Undo step`, async ({ context, sw }) => {
    const page = await open(context);
    const rest = t.original.slice(SELECTED.length);
    const pageIs = (text: string) => expect.poll(() => textOf(page, t.id)).toBe(text);
    await selectRange(page, t.id, 0, SELECTED.length);
    await clickMenu(sw, 'mode:corporate');
    const first = fake('corporate', SELECTED);
    await pageIs(first + rest);
    await expectState(page, 'done');

    await page.locator(`#${t.id}`).click();
    await expect(miniHost(page)).toHaveCount(1);
    await caretAt(page, t.id, first.length); // at the end of our result
    await page.keyboard.type(' indeed');
    const edited = first + ' indeed';
    await pageIs(edited + rest);

    await button(page, 'Retry').click();
    await pageIs(fake('corporate', edited, 'auto', 'retry') + rest);
    await expectState(page, 'done');

    await button(page, 'Undo').click();
    await pageIs(edited + rest);
    await button(page, 'Undo').click();
    await pageIs(first + rest);
  });
}

test('a click outside the window and the field closes it', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  await page.locator('#t-input').click();
  await expect(miniHost(page)).toHaveCount(1);
  await page.locator('#t-para').click();
  await expect(miniHost(page)).toHaveCount(0);
});

test('our result deleted by hand: the next result goes to the window, the page keeps the user\'s text', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-textarea', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  await page.locator('#t-textarea').fill('');
  await button(page, 'Shorter').click();

  await expectState(page, 'copy-only');
  await expect(page.locator('#t-textarea')).toHaveValue('');
  await expect(page.locator('.mw-text')).toHaveText(fake('corporate', fake('corporate', SELECTED), 'auto', 'shorter'));
  await expect(page.locator('.mw-note')).toHaveText('The text was changed while the result was generated.');
});

test('a result that can not be placed (readonly field) is shown in the window; Shorter/Retry work there, Undo/Redo browse the results', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-readonly', 0, 11);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'copy-only');
  const first = fake('corporate', SELECTED);
  await expect(page.locator('.mw-text')).toHaveText(first);
  await expect(button(page, 'Undo')).toBeDisabled(); // the original is no result to go back to

  await button(page, 'Shorter').click();
  const shorter = fake('corporate', first, 'auto', 'shorter');
  await expect(page.locator('.mw-text')).toHaveText(shorter);
  await expect(page.locator('#t-readonly')).toHaveValue('Hello world from the readonly field.');

  await button(page, 'Undo').click();
  await expect(page.locator('.mw-text')).toHaveText(first);
  await expect(button(page, 'Undo')).toBeDisabled();
  await button(page, 'Redo').click();
  await expect(page.locator('.mw-text')).toHaveText(shorter);

  await button(page, 'Retry').click();
  await expect(page.locator('.mw-text')).toHaveText(fake('corporate', SELECTED, 'auto', 'retry'));
});

test('Copy writes the current result to the clipboard', async ({ context, sw }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: API });
  const page = await open(context);
  await selectRange(page, 't-para', 0, 11); // plain text: the window shows the result
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'copy-only');
  await button(page, 'Shorter').click();
  const shorter = fake('corporate', fake('corporate', SELECTED), 'auto', 'shorter');
  await expect(page.locator('.mw-text')).toHaveText(shorter);

  await button(page, 'Copy').click();
  await expect(page.locator('.mw-actions').getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shorter);
});

test('an error offers Retry; the same request is sent again', async ({ context, sw }) => {
  const page = await open(context);
  await page.locator('#t-textarea').fill('boom __FAIL__ boom');
  await selectRange(page, 't-textarea', 0, 18);

  let requests = 0;
  await page.route('**/r/rephrase', (route) => {
    requests++;
    return route.continue();
  });
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'error');
  await expect(button(page, 'Retry')).toBeVisible();
  await expect(button(page, 'Sign in')).toHaveCount(0);

  await button(page, 'Retry').click();
  await expect.poll(() => requests).toBe(2);
  await expectState(page, 'error'); // __FAIL__ fails every time
  await expect(page.locator('#t-textarea')).toHaveValue('boom __FAIL__ boom');
});

test('a failed first attempt can be retried and then replaces the selection', async ({ context, sw }) => {
  const page = await open(context);
  await selectRange(page, 't-input', 0, 11);

  let fail = true;
  await page.route('**/r/rephrase', (route) => (fail ? route.abort('connectionrefused') : route.continue()));
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'error');
  await expect(page.locator('.mw-title')).toHaveText("Can't reach the server. Check your connection.");

  fail = false;
  await button(page, 'Retry').click();
  await expectState(page, 'done');
  await expect(page.locator('#t-input')).toHaveValue(fake('corporate', SELECTED) + ' from the input field.');
});

test('the actions are hidden while generating; Stop is the only one', async ({ context, sw }) => {
  const page = await open(context);
  await page.locator('#t-textarea').fill('__SLOW__ one two three four');
  await selectRange(page, 't-textarea', 0, 27);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'generating');

  await expect(page.locator('.mw-actions button')).toHaveText(['Stop']);
  await page.keyboard.press('Escape');
  await expect(miniHost(page)).toHaveCount(0);
});

test('the very first frame of the window already has its theme, layout and place', async ({ context, sw }) => {
  await sw.evaluate(() => chrome.storage.local.set({ theme: 'dark' }));
  const page = await open(context);
  // Record the window as it is first painted (a MutationObserver fires after Preact's commit and placement).
  await page.evaluate(() => {
    const w = window as unknown as { firstFrame?: { cls: string; top: number } };
    new MutationObserver((_m, docObs) => {
      const root = document.querySelector('[data-airephr-host]')?.shadowRoot;
      if (!root) return;
      docObs.disconnect();
      const grab = () => {
        const mw = root.querySelector<HTMLElement>('.mw');
        if (mw && !w.firstFrame) w.firstFrame = { cls: mw.className, top: mw.getBoundingClientRect().top };
        return !!mw;
      };
      if (!grab()) new MutationObserver((_n, obs) => grab() && obs.disconnect()).observe(root, { childList: true, subtree: true });
    }).observe(document.documentElement, { childList: true });
  });
  await page.locator('#t-textarea').fill('__SLOW__ one two');
  await selectRange(page, 't-textarea', 0, 16);
  await clickMenu(sw, 'mode:corporate');
  await expectState(page, 'done');

  const first = await page.evaluate(() => (window as unknown as { firstFrame: { cls: string; top: number } }).firstFrame);
  expect(first.cls).toContain('dark');
  expect(first.cls).toContain('inline');
  const top = await page.locator('.mw').evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(first.top - top)).toBeLessThan(4); // it does not jump once the result is there
});
