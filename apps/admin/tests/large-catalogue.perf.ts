/**
 * P8-AD-07: the panel stays responsive on the large catalogue (`pnpm db:seed:large`: 5,000 games, 400
 * tags; this file adds 240 categories to its 60, so the pickers hold 300). It measures the time to a usable
 * screen of the dashboard, the games list and the game editor, and the time the games list takes to show
 * a filter, a search and another page, and the category and tag pickers to answer, each against the
 * budget in kyp/adminpanel/testing.md section 8. Run only through `playwright.large-catalogue.config.ts`,
 * which points the API and these reads at the scratch database.
 *
 * Times are taken in the page (`performance.now()`, checked on every frame), from the start of the
 * navigation or from just before the key that starts the change, to the frame where the screen shows the
 * new data with nothing marked busy. Each screen is opened once to warm the server, then measured three
 * times; the median must be within the budget. The numbers are attached to the test (`timings`).
 */
import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from './support/fixtures';
import { withDatabase } from './support/seeded-items';

/**
 * The budgets, in milliseconds (kyp/adminpanel/testing.md section 8): about four times what the
 * development container measured on 2026-12-17, so a slower machine passes and a real slowdown fails.
 */
const BUDGET_MS = {
  /** From the start of a full page load to a usable screen (measured 350 to 460). */
  screen: 2_000,
  /** A filter, search or page change of the games list, to its new rows (measured 145 to 340). */
  listChange: 1_000,
  /** The tag search, from the first key to its matches; it waits 300 ms by design (measured 380). */
  tagSearch: 1_000,
  /** Adding a chosen category: in the browser only (measured 65). */
  categoryAdd: 300,
} as const;

/** How many times each measure is taken after the warm-up. */
const RUNS = 3;

/** The catalogue the check needs; the large seed makes 5,000 games by default. */
const LEAST_GAMES = 2_000;
const CATEGORIES = 300;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
}

/** Records the runs on the test and checks their median against the budget. */
function expectWithin(testInfo: TestInfo, name: string, runs: number[], budget: number): void {
  const middle = median(runs);
  testInfo.annotations.push({
    type: 'timing',
    description: `${name}: median ${String(Math.round(middle))} ms (runs ${runs
      .map((value) => String(Math.round(value)))
      .join(', ')}; budget ${String(budget)} ms)`,
  });
  expect(middle, `${name} (runs: ${runs.join(', ')})`).toBeLessThanOrEqual(budget);
}

/** What a measure waits for, checked in the page on every frame by `readyNow`. */
type Readiness =
  /** The dashboard's numbers have loaded. */
  | { kind: 'dashboard' }
  /** The games table shows rows, its range matches `range`, and the address holds `inAddress`. */
  | { kind: 'games'; range: string; inAddress: string }
  /** The editor shows the game's title, and the category select holds at least `options` entries. */
  | { kind: 'editor'; options: number }
  /** The game's categories list `name`. */
  | { kind: 'category added'; name: string }
  /** The tag search shows matches, every one with `name` in it. */
  | { kind: 'tag matches'; name: string };

/**
 * Runs in the page (Playwright sends the function itself: the panel's CSP allows no eval, so no strings).
 * `performance.now()` once `want` holds and nothing is marked busy, else `false`.
 */
function readyNow(want: Readiness): number | false {
  const range = document.querySelector('nav[aria-label="Pagination"] p')?.textContent ?? '';
  const holds = (): boolean => {
    switch (want.kind) {
      case 'dashboard':
        return [...document.querySelectorAll('section')].some(
          (section) =>
            /Games by status/.test(section.textContent) && section.querySelector('a') !== null,
        );
      case 'games':
        return (
          location.search.includes(want.inAddress) &&
          document.querySelectorAll('table[aria-label="Games"] tbody tr').length > 0 &&
          new RegExp(want.range).test(range)
        );
      case 'editor': {
        const title = document.querySelector('form[aria-label="Basic"] input[name="title"]');
        const label = [...document.querySelectorAll('label')].find(
          (node) => node.textContent === 'Add a category',
        );
        const select = label === undefined ? null : document.getElementById(label.htmlFor);
        return (
          title instanceof HTMLInputElement &&
          title.value !== '' &&
          select instanceof HTMLSelectElement &&
          !select.disabled &&
          select.options.length >= want.options
        );
      }
      case 'category added':
        return [...document.querySelectorAll('input[type="radio"]')].some(
          (radio) => radio.closest('label')?.textContent.trim() === want.name,
        );
      case 'tag matches': {
        const buttons = [...document.querySelectorAll('ul[aria-label="Matching tags"] button')];
        return (
          buttons.length > 0 &&
          buttons.every((button) => (button.getAttribute('aria-label') ?? '').includes(want.name))
        );
      }
    }
  };
  return holds() && document.querySelector('[aria-busy="true"]') === null
    ? performance.now()
    : false;
}

/** Waits, checking every frame, until `want` holds, and returns `performance.now()` at that frame. */
async function readyAt(page: Page, want: Readiness): Promise<number> {
  const handle = await page.waitForFunction(readyNow, want, { polling: 'raf', timeout: 30_000 });
  const at: unknown = await handle.jsonValue();
  return typeof at === 'number' ? at : Number.NaN;
}

/** Time from the start of a full load of `path` to the frame where `want` holds. */
async function timeToUsable(page: Page, path: string, want: Readiness): Promise<number> {
  await page.goto(path);
  // `performance.now()` counts from the start of this navigation.
  return readyAt(page, want);
}

/** Time from just before `act` to the frame where `want` holds. */
async function timeOfChange(
  page: Page,
  act: () => Promise<void>,
  want: Readiness,
): Promise<number> {
  const before = await page.evaluate(() => performance.now());
  await act();
  return (await readyAt(page, want)) - before;
}

/** The games list shows rows and its range ("1–24 of 4,300") matches `range`. */
function gamesShown(range: string, inAddress = ''): Readiness {
  return { kind: 'games', range, inAddress };
}

const DASHBOARD_READY: Readiness = { kind: 'dashboard' };
const EDITOR_READY: Readiness = { kind: 'editor', options: CATEGORIES - 20 };

interface Catalogue {
  /** A published game with a few categories and tags, for the editor. */
  gameId: string;
  /** Names of tags the game does not have, one for each run of the tag search. */
  tagNames: string[];
  /** The top-level category with the most games, by its name. */
  busyCategory: string;
}

let catalogue: Catalogue;

/**
 * Checks that the database is the large catalogue, adds 240 categories (20 under each top-level one) so
 * the pickers hold 300, and picks what the tests open.
 */
test.beforeAll(async () => {
  catalogue = await withDatabase(async (client) => {
    const games = await client.query<{ total: string }>(
      'select count(*) as total from games where deleted_at is null',
    );
    const total = Number(games.rows[0]?.total ?? 0);
    if (total < LEAST_GAMES) {
      throw new Error(
        `The database has ${String(total)} games. Run pnpm db:seed:large, then this check with ` +
          'pnpm --filter @zappyo/admin test:large-catalogue (kyp/adminpanel/testing.md section 8).',
      );
    }
    await client.query(
      `insert into categories (id, slug, name, parent_id, is_visible, sort_order, updated_at)
       select uuidv7(), parent.slug || '-pack-' || n, parent.name || ' Pack ' || n, parent.id, true,
              100 + n, now()
         from categories parent cross join generate_series(1, 20) as n
        where parent.parent_id is null and parent.deleted_at is null
          and (select count(*) from categories where deleted_at is null) < $1
       on conflict do nothing`,
      [CATEGORIES],
    );
    const game = await client.query<{ id: string }>(
      `select g.id from games g
        where g.status = 'PUBLISHED' and g.deleted_at is null
          and (select count(*) from game_categories c where c.game_id = g.id) between 2 and 4
          and (select count(*) from game_tags t where t.game_id = g.id) between 2 and 10
        order by g.plays_count desc limit 1`,
    );
    const gameId = game.rows[0]?.id ?? '';
    const tags = await client.query<{ name: string }>(
      `select name from tags t
        where t.deleted_at is null
          and not exists (select 1 from game_tags gt where gt.tag_id = t.id and gt.game_id = $1)
        order by name desc limit $2`,
      [gameId, RUNS],
    );
    const category = await client.query<{ name: string }>(
      `select c.name from categories c where c.parent_id is null and c.deleted_at is null
        order by c.games_count desc limit 1`,
    );
    return {
      gameId,
      tagNames: tags.rows.map((row) => row.name),
      busyCategory: category.rows[0]?.name ?? '',
    };
  });
  expect(catalogue.gameId).not.toBe('');
  expect(catalogue.tagNames).toHaveLength(RUNS);
});

test('the dashboard is usable within the budget', async ({ page, signInAs }, testInfo) => {
  await signInAs();
  await timeToUsable(page, '/', DASHBOARD_READY);
  const runs: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    runs.push(await timeToUsable(page, '/', DASHBOARD_READY));
  }
  expectWithin(testInfo, 'Dashboard, time to usable', runs, BUDGET_MS.screen);
});

test('the games list is usable, and filters, searches and pages within the budget', async ({
  page,
  signInAs,
}, testInfo) => {
  await signInAs();
  const firstPage = gamesShown('^1–24 of ');
  await timeToUsable(page, '/games', firstPage);
  const loads: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    loads.push(await timeToUsable(page, '/games', firstPage));
  }
  expectWithin(testInfo, 'Games list, time to usable', loads, BUDGET_MS.screen);
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toContainText(/of [\d,]{5,}/);

  const statusChanges: number[] = [];
  const pageChanges: number[] = [];
  const searches: number[] = [];
  const categoryChanges: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    await page.goto('/games');
    await readyAt(page, firstPage);
    const table = page.getByRole('table', { name: 'Games' });
    await expect(table).toBeVisible();

    statusChanges.push(
      await timeOfChange(
        page,
        () =>
          page
            .getByRole('combobox', { name: 'Status', exact: true })
            .selectOption({ label: 'Draft' })
            .then(() => undefined),
        gamesShown('^1–\\d+ of ', 'status=DRAFT'),
      ),
    );
    pageChanges.push(
      await timeOfChange(
        page,
        () =>
          page
            .getByRole('navigation', { name: 'Pagination' })
            .getByRole('button', { name: 'Next' })
            .click(),
        gamesShown('^25–'),
      ),
    );
    await page.goto('/games');
    await readyAt(page, firstPage);
    searches.push(
      await timeOfChange(
        page,
        async () => {
          await page
            .getByRole('searchbox', { name: 'Search by title, slug or game key' })
            .fill('Turbo');
          await page.keyboard.press('Enter');
        },
        gamesShown('^1–\\d+ of ', 'q=Turbo'),
      ),
    );
    categoryChanges.push(
      await timeOfChange(
        page,
        () =>
          page
            .getByRole('combobox', { name: 'Category', exact: true })
            .selectOption({ label: catalogue.busyCategory })
            .then(() => undefined),
        gamesShown('^1–\\d+ of ', 'categoryId='),
      ),
    );
  }
  expectWithin(testInfo, 'Games list, status filter', statusChanges, BUDGET_MS.listChange);
  expectWithin(testInfo, 'Games list, next page', pageChanges, BUDGET_MS.listChange);
  expectWithin(testInfo, 'Games list, search', searches, BUDGET_MS.listChange);
  expectWithin(testInfo, 'Games list, category filter', categoryChanges, BUDGET_MS.listChange);

  // A page deep in the list.
  const deep: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    deep.push(await timeToUsable(page, '/games?page=150', gamesShown('^3,577–')));
  }
  expectWithin(testInfo, 'Games list, page 150, time to usable', deep, BUDGET_MS.screen);
});

test('the game editor is usable, and its category and tag pickers answer within the budget', async ({
  page,
  signInAs,
}, testInfo) => {
  await signInAs();
  const path = `/games/${catalogue.gameId}/basic`;
  await timeToUsable(page, path, EDITOR_READY);
  const loads: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    loads.push(await timeToUsable(page, path, EDITOR_READY));
  }
  expectWithin(testInfo, 'Game editor, time to usable', loads, BUDGET_MS.screen);

  const form = page.getByRole('form', { name: 'Basic' });
  const select = form.getByLabel('Add a category');
  expect(await select.locator('option').count()).toBeGreaterThan(CATEGORIES - 20);

  const adds: number[] = [];
  const searches: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    const option = select.locator('option').nth(run + 1);
    const name = ((await option.textContent()) ?? '').trim();
    await select.selectOption({ label: name });
    adds.push(
      await timeOfChange(page, () => form.getByRole('button', { name: 'Add category' }).click(), {
        kind: 'category added',
        name,
      }),
    );

    // A tag's whole name: the search is ready when every match it shows has that name in it.
    const search = form.getByLabel('Find a tag to add');
    await search.fill('');
    const tagName = catalogue.tagNames[run] ?? '';
    searches.push(
      await timeOfChange(page, () => search.pressSequentially(tagName), {
        kind: 'tag matches',
        name: tagName,
      }),
    );
  }
  expectWithin(testInfo, 'Game editor, add a category', adds, BUDGET_MS.categoryAdd);
  // The search waits 300 ms after the last key by design; the time counts from the first key.
  expectWithin(testInfo, 'Game editor, tag search', searches, BUDGET_MS.tagSearch);
});
