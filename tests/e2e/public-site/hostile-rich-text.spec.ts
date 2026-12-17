/**
 * P4-PL-02, end-to-end part: the shared hostile rich-text set (`HOSTILE_RICH_TEXT` from
 * `@zappyo/test-fixtures`) saved in the admin panel through a CMS page and through a game's Content tab runs
 * nothing on the public pages. Each is saved twice: pasted into the panel's editor, as an admin pasting from
 * another site would, and sent as it is through the admin API, as someone going around the editor would, so
 * the API's sanitiser and the website's renderer meet the raw set too. On the website no dialog opens, no
 * script error happens, and the text drawn (in the page and in the HTML the website sends) has nothing
 * `findUnsafeRichText` calls unsafe, while the plain text in the set is still there.
 */
import { expect, test, type Page } from '@playwright/test';
import { csrfToken } from '@admin-tests/categories';
import { readTestGame } from '@admin-tests/games';
import { waitForHydration } from '@admin-tests/hydration';
import { findUnsafeRichText, HOSTILE_RICH_TEXT } from '@zappyo/test-fixtures';
import { AdminPageSchema, dataOf } from '@zappyo/validation';

import { ADMIN_TEST_ORIGIN, createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  deleteTestContent,
  idFromPanelUrl,
  pasteIntoEditor,
  trackTestPage,
} from '../fixtures/cms-content';
import { deleteTestGames } from '../fixtures/game-builds';
import { deleteTestCategories } from '../fixtures/publication';
import {
  gamePath,
  openWebsite,
  publishedGamesInNewCategory,
  uniqueSuffix,
  WEBSITE_CATCH_UP_MS,
} from '../fixtures/public-site';
import { WEB_TEST_ORIGIN } from '../fixtures/website';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);
test.afterEach(deleteTestContent);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** A game's rich-text fields hold at most 50,000 characters; the oversized case goes through the page. */
const GAME_HTML_MAX_LENGTH = 50_000;

/** The set between two marker paragraphs, so the drawn text can be found on the page. */
function hostilePieces(marker: string, { forGame }: { forGame: boolean }): string[] {
  const cases = HOSTILE_RICH_TEXT.filter(
    (item) => !forGame || item.html.length < GAME_HTML_MAX_LENGTH / 2,
  );
  return [`<p>${marker} start</p>`, ...cases.map((item) => item.html), `<p>${marker} end</p>`];
}

/** The set as one stored text, as someone going around the editor would send it. */
function hostileHtml(marker: string, options: { forGame: boolean }): string {
  return hostilePieces(marker, options).join('\n');
}

/** Plain text the set keeps (`mustKeep`), which must still be on the page. */
const KEPT_TEXT = HOSTILE_RICH_TEXT.flatMap((item) =>
  item.mustKeep === undefined ? [] : [item.mustKeep],
);

/**
 * WebKit's report of a fetch that a navigation cancelled, raised as a page error: the website's own
 * prefetches and requests, cut short when the test moves on. Not something the hostile text ran. WebKit
 * gives it as `/localhost:3102/new-games?_rsc=… due to access control checks.`; the full form
 * (`Fetch API cannot load http://localhost:3102/…`) is matched too.
 */
const CANCELLED_OWN_FETCH = new RegExp(
  `^(?:Fetch API cannot load )?(?:https?:)?/?/${new URL(WEB_TEST_ORIGIN).host}/\\S* due to access control checks\\.$`,
  'u',
);

/** Records every dialog (dismissed at once) and script error of a website tab. */
function watchForExecution(site: Page): { dialogs: string[]; errors: string[] } {
  const dialogs: string[] = [];
  const errors: string[] = [];
  site.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  site.on('pageerror', (error) => {
    if (!CANCELLED_OWN_FETCH.test(error.message)) {
      errors.push(error.message);
    }
  });
  return { dialogs, errors };
}

/**
 * The website's rich-text box that holds the marker paragraph, cut from the HTML it sent: from the box's
 * opening `<div>` to its matching end. The website sends that box as cleaned, well-formed HTML.
 */
function servedRichText(served: string, marker: string): string {
  const markerAt = served.indexOf(`<p>${marker} start</p>`);
  expect(markerAt, 'the marker is in the HTML').toBeGreaterThan(-1);
  const opening = served.lastIndexOf('<div', markerAt);
  const divTags = /<(\/?)div\b[^>]*>/g;
  divTags.lastIndex = opening;
  let depth = 0;
  for (let tag = divTags.exec(served); tag !== null; tag = divTags.exec(served)) {
    depth += tag[1] === '/' ? -1 : 1;
    if (depth === 0) {
      return served.slice(opening, tag.index + tag[0].length);
    }
  }
  throw new Error('The rich-text box has no end.');
}

/**
 * Opens `path` until the marker paragraph is there, then checks the rich-text box around it: nothing unsafe
 * in what the browser drew, nor in the same box of the HTML the website sent, and the kept text still
 * readable. `wholeSet`: the end marker came through too (pasted pieces cannot swallow each other; in one
 * stored text, the sanitiser drops what follows an unclosed `<noscript>`).
 */
async function expectHarmlessOnWebsite(
  site: Page,
  path: string,
  marker: string,
  { wholeSet }: { wholeSet: boolean },
): Promise<void> {
  const start = site.getByText(`${marker} start`, { exact: true });
  await expect(async () => {
    await site.goto(`${WEB_TEST_ORIGIN}${path}`);
    await expect(start).toBeAttached({ timeout: 2_000 });
  }).toPass({ timeout: WEBSITE_CATCH_UP_MS, intervals: [500, 1_000, 2_000] });
  const drawn = await start.locator('xpath=..').innerHTML();
  if (wholeSet) {
    expect(drawn).toContain(`${marker} end`);
  }
  expect(findUnsafeRichText(drawn), `${path}, drawn`).toEqual([]);
  for (const text of KEPT_TEXT) {
    expect(drawn, text).toContain(text);
  }

  const served = servedRichText(await (await fetch(`${WEB_TEST_ORIGIN}${path}`)).text(), marker);
  expect(findUnsafeRichText(served), `${path}, served`).toEqual([]);
  for (const text of KEPT_TEXT) {
    expect(served, text).toContain(text);
  }
}

test('the hostile set saved through a CMS page runs nothing on the public page', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const title = `Hostile page ${suffix}`;
  const site = await openWebsite(context);
  const seen = watchForExecution(site);

  // Pasted into the page editor, created and published in the panel.
  const pasted = `Pasted ${suffix}`;
  await page.goto('/pages/new');
  const create = page.getByRole('button', { name: 'Create page' });
  await waitForHydration(create);
  await page.getByLabel('Title (required)').fill(title);
  const editor = page.getByRole('textbox', { name: 'Content' });
  await editor.click();
  await pasteIntoEditor(editor, hostilePieces(pasted, { forGame: false }));
  await expect(editor.getByText(`${pasted} end`)).toBeVisible();
  await create.click();
  await expect(page).toHaveURL(/\/pages\/[0-9a-f-]{36}$/);
  const pageId = idFromPanelUrl(page);
  trackTestPage(page, pageId);
  const actions = page.getByRole('group', { name: 'Status actions' });
  await waitForHydration(actions);
  await actions.getByRole('button', { name: 'Publish', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: `Publish '${title}'?` })
    .getByRole('button', { name: 'Publish page', exact: true })
    .click();
  await expect(
    page.getByText('Page published. The website updates within a few seconds.'),
  ).toBeVisible();
  const loaded = await page.request.get(`/api/v1/admin/pages/${pageId}`);
  const saved = dataOf(AdminPageSchema).parse(await loaded.json()).data;
  await expectHarmlessOnWebsite(site, `/${saved.slug}`, pasted, { wholeSet: true });

  // The raw set, sent around the editor through the admin API.
  const raw = `Raw ${suffix}`;
  const changed = await page.request.patch(`/api/v1/admin/pages/${pageId}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { contentHtml: hostileHtml(raw, { forGame: false }), updatedAt: saved.updatedAt },
  });
  expect(changed.status(), await changed.text()).toBe(200);
  await expectHarmlessOnWebsite(site, `/${saved.slug}`, raw, { wholeSet: false });

  expect(seen).toEqual({ dialogs: [], errors: [] });
});

test('the hostile set saved through a game’s Content tab runs nothing on the game page', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000);
  const suffix = uniqueSuffix();
  const { games } = await publishedGamesInNewCategory(page, `Hostile ${suffix}`, [
    `Hostile Game ${suffix}`,
  ]);
  const [game] = games;
  if (game === undefined) {
    throw new Error('One game was made.');
  }
  const site = await openWebsite(context);
  const seen = watchForExecution(site);

  // Pasted into How to play on the Content tab and saved.
  const pasted = `Pasted ${suffix}`;
  await page.goto(`/games/${game.id}/content`);
  const form = page.getByRole('form', { name: 'Content' });
  const editor = form.getByRole('textbox', { name: 'How to play' });
  await expect(editor).toBeVisible();
  await waitForHydration(page.getByRole('main'));
  await editor.click();
  await pasteIntoEditor(editor, hostilePieces(pasted, { forGame: true }));
  await expect(editor.getByText(`${pasted} end`)).toBeVisible();
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Game saved. The website updates within a few seconds.'),
  ).toBeVisible();
  await expectHarmlessOnWebsite(site, gamePath(game), pasted, { wholeSet: true });

  // The raw set, sent around the editor through the admin API.
  const raw = `Raw ${suffix}`;
  const changed = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: {
      howToPlayHtml: hostileHtml(raw, { forGame: true }),
      updatedAt: (await readTestGame(page, game.id)).updatedAt,
    },
  });
  expect(changed.status(), await changed.text()).toBe(200);
  await expectHarmlessOnWebsite(site, gamePath(game), raw, { wholeSet: false });

  expect(seen).toEqual({ dialogs: [], errors: [] });
});
