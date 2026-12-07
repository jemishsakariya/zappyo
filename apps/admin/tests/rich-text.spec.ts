/**
 * P2-AD-04: the rich-text editor and viewer in a real browser. Text written in the gallery's editor (a
 * heading, bold, a list, links and a library image) is saved as a category description through the API and
 * comes back as the same HTML, apart from the `rel` the server adds to links to other sites; the viewer
 * shows it. Pasted scripts and event attributes never run or reach the value, the toolbar works from the
 * keyboard, the CSP blocks nothing (TipTap's own style tag is off), and axe passes in both themes.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Locator, type Page } from '@playwright/test';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { watchForViolations } from './support/csp-watch';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil } from './support/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from './support/media-library';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** Opens the gallery and waits for the lazily loaded editor. */
async function openEditor(page: Page): Promise<{ demo: Locator; editor: Locator }> {
  await page.goto('/internal/gallery');
  const demo = page.locator('#rich-text-demo');
  const editor = demo.getByRole('textbox', { name: 'Sample description' });
  await expect(editor).toBeVisible();
  // The editor is ready once typing changes the value.
  await expect(async () => {
    await editor.click();
    await page.keyboard.type('x');
    await expect(demo.getByTestId('rich-text-value')).toHaveText('<p>x</p>', { timeout: 1_000 });
  }).toPass();
  await page.keyboard.press('Backspace');
  await expect(demo.getByTestId('rich-text-value')).toHaveText('');
  return { demo, editor };
}

function toolbarButton(demo: Locator, name: string): Locator {
  return demo.getByRole('toolbar', { name: 'Formatting, Sample description' }).getByRole('button', {
    name,
    exact: true,
  });
}

/** Clicks a formatting button and waits for focus to come back to the text (TipTap gives it a frame later). */
async function format(demo: Locator, editor: Locator, name: string): Promise<void> {
  await toolbarButton(demo, name).click();
  await expect(editor).toBeFocused();
}

/** Selects the current line and links it to this address through the link dialog. */
async function linkLine(page: Page, demo: Locator, address: string): Promise<void> {
  await page.keyboard.press('Shift+Home');
  await toolbarButton(demo, 'Link').click();
  const dialog = page.getByRole('dialog', { name: 'Add a link' });
  await dialog.getByRole('textbox', { name: 'Address' }).fill(address);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(toolbarButton(demo, 'Link')).toBeFocused();
}

/** Scripts, event attributes, frames, styles and bad addresses, as they might come from another page. */
const PASTED_ATTACK =
  '<p onclick="alert(1)">Hello<script>alert(2)</script></p>' +
  '<img src="x" onerror="alert(3)"><a href="javascript:alert(4)">bad</a>' +
  '<iframe src="javascript:alert(5)"></iframe><svg onload="alert(6)"></svg>' +
  '<style>body{display:none}</style><a href="https://example.com" target="_blank">good</a>';

async function csrfToken(page: Page): Promise<string> {
  const session = z
    .object({ data: z.object({ csrfToken: z.string() }) })
    .parse(await (await page.request.get('/api/v1/admin/auth/session')).json());
  return session.data.csrfToken;
}

test('text written in the editor round-trips through the API and shows in the viewer', async ({
  page,
}) => {
  const problems = await watchForViolations(page);
  await openLibrary(page);
  const imageName = uniqueName('rich-text');
  const imageId = await uploadInLibrary(page, imageName);
  const media = z
    .object({ data: z.object({ url: z.string(), width: z.number(), height: z.number() }) })
    .parse(await (await page.request.get(`/api/v1/admin/media/${imageId}`)).json()).data;

  const { demo, editor } = await openEditor(page);
  await page.keyboard.type('Rules');
  await format(demo, editor, 'Heading 2');
  await expect(toolbarButton(demo, 'Heading 2')).toHaveAttribute('aria-pressed', 'true');
  await editor.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Jump over the ');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('rocks');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('.');
  await page.keyboard.press('Enter');
  await format(demo, editor, 'Bulleted list');
  await page.keyboard.type('Arrows move');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Space jumps');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Read the guide');
  await linkLine(page, demo, 'https://example.com/guide');
  // Back in the text, the link still selected: on to the end of the line.
  await editor.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('All games');
  await linkLine(page, demo, '/games');
  await editor.press('End');

  const imageButton = toolbarButton(demo, 'Image');
  await imageButton.click();
  const picker = page.getByRole('dialog', { name: 'Insert an image' });
  await picker.getByLabel('Search media').fill(imageName);
  await picker.getByRole('button', { name: `Choose ${imageName}` }).click();
  await picker.getByRole('button', { name: 'Use this file' }).click();
  await expect(picker).toBeHidden();
  await expect(imageButton).toBeFocused();

  const image = `<img src="${media.url}" alt="" width="${String(media.width)}" height="${String(media.height)}">`;
  const written =
    '<h2>Rules</h2><p>Jump over the <strong>rocks</strong>.</p>' +
    '<ul><li><p>Arrows move</p></li><li><p>Space jumps</p></li></ul>' +
    '<p><a href="https://example.com/guide">Read the guide</a></p>' +
    `<p><a href="/games">All games</a></p>${image}`;
  await expect(demo.getByTestId('rich-text-value')).toHaveText(written);

  // Saved as a category description, through the API as the panel would send it.
  const created = await page.request.post('/api/v1/admin/categories', {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { name: `Rich text ${randomBytes(3).toString('hex')}`, descriptionHtml: written },
  });
  expect(created.status()).toBe(201);
  const { id } = z.object({ data: z.object({ id: z.string() }) }).parse(await created.json()).data;
  const stored = z
    .object({ data: z.object({ descriptionHtml: z.string() }) })
    .parse(await (await page.request.get(`/api/v1/admin/categories/${id}`)).json())
    .data.descriptionHtml;
  // The same HTML. The server only marks the link to another site, and writes `<img … />`.
  expect(stored).toBe(
    written
      .replace(
        '<a href="https://example.com/guide">',
        '<a href="https://example.com/guide" rel="noopener nofollow">',
      )
      .replace(image, image.replace(/>$/, ' />')),
  );

  // The viewer shows it (here, the editor's value: the same HTML as stored, apart from `rel`).
  const preview = demo.getByRole('region', { name: 'Preview' });
  await expect(preview.getByRole('heading', { level: 2, name: 'Rules' })).toBeVisible();
  await expect(preview.locator('strong')).toHaveText('rocks');
  await expect(preview.getByRole('listitem')).toHaveText(['Arrows move', 'Space jumps']);
  await expect(preview.getByRole('link', { name: 'Read the guide' })).toHaveAttribute(
    'rel',
    'noopener noreferrer',
  );
  await expect(preview.getByRole('link', { name: 'All games' })).toHaveAttribute('href', '/games');
  // `alt=""` makes the image decorative, so it has no `img` role.
  const shown = preview.locator('img');
  await expect(shown).toHaveAttribute('src', media.url);
  await expect
    .poll(() =>
      shown.evaluate((element) => (element instanceof HTMLImageElement ? element.naturalWidth : 0)),
    )
    .toBeGreaterThan(0);
  expect(await problems()).toEqual([]);
});

test('pasted scripts and event attributes never run or reach the value', async ({ page }) => {
  const problems = await watchForViolations(page);
  const alerts: string[] = [];
  page.on('dialog', async (dialog) => {
    alerts.push(dialog.message());
    await dialog.dismiss();
  });
  const { demo, editor } = await openEditor(page);
  // The editor's own paste handling (Firefox ignores data given to a made-up paste event).
  await editor.evaluate((element, html) => {
    const tiptap: unknown = Reflect.get(element, 'editor');
    const view: unknown =
      typeof tiptap === 'object' && tiptap !== null ? Reflect.get(tiptap, 'view') : undefined;
    const pasteHtml: unknown =
      typeof view === 'object' && view !== null ? Reflect.get(view, 'pasteHTML') : undefined;
    if (typeof pasteHtml !== 'function') {
      throw new Error('No editor on this element.');
    }
    Reflect.apply(pasteHtml, view, [html]);
  }, PASTED_ATTACK);
  await expect(demo.getByTestId('rich-text-value')).toHaveText(
    '<p>Hello</p><p>bad<a href="https://example.com/">good</a></p>',
  );
  await editor.locator('p').first().click();
  await expect(editor.locator('script, iframe, img, svg, style, [onclick], [target]')).toHaveCount(
    0,
  );
  await expect(
    demo.getByRole('region', { name: 'Preview' }).locator('script, img, iframe'),
  ).toHaveCount(0);
  expect(alerts).toEqual([]);
  // The editor reads pasted HTML in a detached document, which keeps the page's CSP: the browser reports
  // refusing the pasted event handlers and style there. Those refusals are all it may report.
  const refusedPaste =
    /inline event handler|event handler \(script-src-attr\)|script-src-attr blocked inline|inline style|style-src-elem blocked inline|\(style-src-elem\)/i;
  expect((await problems()).filter((problem) => !refusedPaste.test(problem))).toEqual([]);
});

test('the toolbar is one tab stop, the arrow keys move through it, and Escape leaves the text', async ({
  page,
}) => {
  const { demo, editor } = await openEditor(page);
  await page.keyboard.type('Play');
  await editor.press('Shift+Tab');
  await expect(toolbarButton(demo, 'Heading 2')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(toolbarButton(demo, 'Bold')).toBeFocused();
  await page.keyboard.press('End');
  await expect(toolbarButton(demo, 'Table')).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await expect(toolbarButton(demo, 'Table')).toBeFocused();
  // Tab goes on to the text; Shift+Tab comes back to the button used last.
  await page.keyboard.press('Tab');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(toolbarButton(demo, 'Table')).toBeFocused();

  // Enter on Table inserts one; inside it Tab moves between cells, and Escape goes to the toolbar.
  await page.keyboard.press('Enter');
  await expect(demo.getByTestId('rich-text-value')).toContainText('<table');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toolbarButton(demo, 'Table')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  // Out of the editor altogether, to what comes before it on the page.
  await expect(demo.locator(':focus')).toHaveCount(0);
});

test('the editor, the viewer and the link dialog pass axe in both themes', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((value) => {
      localStorage.setItem('zappyo:admin-theme:v1', value);
    }, theme);
    const { demo, editor } = await openEditor(page);
    await page.keyboard.type('Rules');
    await format(demo, editor, 'Heading 2');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Read the guide');
    await linkLine(page, demo, 'https://example.com/guide');
    const block = await new AxeBuilder({ page }).include('#rich-text-demo').analyze();
    expect(block.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

    const dialog = page.getByRole('dialog', { name: 'Edit the link' });
    await clickUntil(toolbarButton(demo, 'Link'), () =>
      expect(dialog).toBeVisible({ timeout: CLICK_EFFECT_TIMEOUT_MS }),
    );
    await dialog.getByRole('textbox', { name: 'Address' }).fill('javascript:alert(1)');
    await dialog.getByRole('button', { name: 'Save link' }).click();
    await expect(dialog.getByText('Enter a web address')).toBeVisible();
    const open = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(open.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
    await page.keyboard.press('Escape');
  }
});
