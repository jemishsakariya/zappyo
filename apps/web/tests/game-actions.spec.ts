/**
 * P3-FE-13: the game page's action bar for real. Votes go to the API with the visitor's own cookie, show at
 * once and survive a reload; the count shows once the game has enough votes; Share copies the page's
 * address where the browser has no share sheet.
 */
import { type Page } from '@playwright/test';

import { expect, test } from './support/csp-test';
import { refreshGame } from './support/example-game';
import {
  createDraftGame,
  publishGame,
  removeGame,
  uuidV7,
  type TestGame,
} from './support/game-state';
import { withClient } from './support/database';

let game: TestGame;

const DEVELOPER = 'Pixel Forge';

test.beforeEach(async ({ request }) => {
  game = await createDraftGame();
  await withClient(async (client) => {
    await client.query(`update games set developer_name = $1 where id = $2`, [
      DEVELOPER,
      game.gameId,
    ]);
  });
  await publishGame(game);
  await refreshGame(request, game.slug);
});

test.afterEach(async () => {
  await removeGame(game);
});

/**
 * Votes from other visitors, written straight to the table and the game's counters (which the API keeps
 * in step with the votes, decision BE-0022), so the game has a summary to show.
 */
async function addOtherVotes(likes: number): Promise<void> {
  await withClient(async (client) => {
    for (let index = 0; index < likes; index += 1) {
      await client.query(
        `insert into game_ratings (id, game_id, visitor_hash, value, updated_at) values ($1, $2, $3, 1, now())`,
        [uuidV7(), game.gameId, `other-visitor-${String(index)}`],
      );
    }
    await client.query(`update games set likes_count = likes_count + $1 where id = $2`, [
      likes,
      game.gameId,
    ]);
  });
}

function likeButton(page: Page) {
  return page.getByRole('button', { name: /^Like/ });
}

function dislikeButton(page: Page) {
  return page.getByRole('button', { name: 'Dislike' });
}

async function expectVote(page: Page, like: boolean, dislike: boolean): Promise<void> {
  await expect(likeButton(page)).toBeEnabled();
  await expect(likeButton(page)).toHaveAttribute('aria-pressed', String(like));
  await expect(dislikeButton(page)).toHaveAttribute('aria-pressed', String(dislike));
}

test('a visitor likes, switches to dislike and takes the vote back, and each vote survives a reload', async ({
  page,
}) => {
  await addOtherVotes(11);
  await page.goto(`/games/${game.slug}`);
  await expect(page.getByText(`by ${DEVELOPER}`)).toBeVisible();
  await expectVote(page, false, false);
  await expect(likeButton(page)).toHaveAccessibleName('Like, 11 likes');

  await likeButton(page).click();
  await expectVote(page, true, false);
  await expect(likeButton(page)).toHaveAccessibleName('Like, 12 likes');
  await page.reload();
  await expectVote(page, true, false);
  await expect(likeButton(page)).toHaveAccessibleName('Like, 12 likes');

  await dislikeButton(page).click();
  await expectVote(page, false, true);
  await expect(likeButton(page)).toHaveAccessibleName('Like, 11 likes');
  await page.reload();
  await expectVote(page, false, true);

  await dislikeButton(page).click();
  await expectVote(page, false, false);
  await page.reload();
  await expectVote(page, false, false);
  await expect(likeButton(page)).toHaveAccessibleName('Like, 11 likes');
});

test('a game with few votes shows the buttons without a count', async ({ page }) => {
  await page.goto(`/games/${game.slug}`);
  await expectVote(page, false, false);
  await expect(likeButton(page)).toHaveAccessibleName('Like');
  await likeButton(page).click();
  await expectVote(page, true, false);
  await expect(likeButton(page)).toHaveAccessibleName('Like');
});

/** The text the page last wrote to the clipboard, kept by the init script below (Firefox and WebKit). */
async function lastCopiedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const copied: unknown = Reflect.get(window, '__zappyoCopied');
    return Array.isArray(copied) ? String(copied.at(-1)) : '';
  });
}

test('Share copies the page address and says "Link copied"', async ({
  page,
  context,
  browserName,
}) => {
  // Only Chromium lets a test read the clipboard; in Firefox and WebKit the page's own copy is recorded on
  // its way to the real clipboard (P8-FE-05).
  const readsClipboard = browserName === 'chromium';
  if (readsClipboard) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  // The copy-link path: a browser without a share sheet (most desktop browsers).
  await page.addInitScript((recordCopies) => {
    Reflect.deleteProperty(Navigator.prototype, 'share');
    if (recordCopies) {
      const copied: string[] = [];
      Reflect.set(window, '__zappyoCopied', copied);
      const writeText = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = async (text: string): Promise<void> => {
        copied.push(text);
        await writeText(text);
      };
    }
  }, !readsClipboard);
  await page.goto(`/games/${game.slug}`);

  const share = page.getByRole('button', { name: 'Share' });
  await share.click();
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const copiedText = readsClipboard
    ? await page.evaluate(() => navigator.clipboard.readText())
    : await lastCopiedText(page);
  expect(copiedText).toBe(page.url());
  await expect(share).toHaveText('Share');
});
