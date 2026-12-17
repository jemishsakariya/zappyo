/**
 * P2-AD-01: the sortable list and tree in a real browser, on the gallery's make-believe data. A row is
 * dragged with the mouse by its grip; the keyboard picks up, moves and drops; a failed save snaps back
 * with the error; axe passes in both themes.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { waitForHydration } from './support/hydration';
import { GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON } from './support/gallery';

test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);

const list = (page: Page) => page.getByRole('list', { name: 'Homepage sections' });
const tree = (page: Page) => page.getByRole('list', { name: 'Categories' });

/**
 * Drags a grip with the mouse, in small steps as a person would. `beforeDrop` waits for what the page shows
 * while dragging: WebKit can handle the release before the last moves.
 */
async function drag(
  page: Page,
  grip: Locator,
  by: { x: number; y: number },
  beforeDrop?: () => Promise<void>,
): Promise<void> {
  // Waits until nothing (such as a toast) covers the grip and it has stopped moving: the gallery's
  // sample table above loads its rows after the page.
  await grip.hover();
  let box = await grip.boundingBox();
  await expect
    .poll(async () => {
      const previous = box;
      box = await grip.boundingBox();
      return previous !== null && box !== null && previous.y === box.y && previous.x === box.x;
    })
    .toBe(true);
  if (box === null) {
    throw new Error('The grip is not on the screen.');
  }
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(start.x + (by.x * step) / 10, start.y + (by.y * step) / 10);
  }
  await beforeDrop?.();
  await page.mouse.up();
}

/** Waits until the tree row named `name` is drawn at `depth`, as it is while dragged sideways. */
const drawnAt = (page: Page, name: string, depth: number) => async (): Promise<void> => {
  await expect(
    tree(page)
      .getByRole('listitem')
      .filter({ hasText: new RegExp(`^${name}$`, 'u') }),
  ).toHaveAttribute('data-depth', String(depth));
};

/** The height of one row, to drag by whole rows. */
async function rowHeight(rows: Locator): Promise<number> {
  const [first, second] = await Promise.all([rows.nth(0).boundingBox(), rows.nth(1).boundingBox()]);
  if (first === null || second === null) {
    throw new Error('The rows are not on the screen.');
  }
  return second.y - first.y;
}

test.beforeEach(async ({ context, page }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/internal/gallery');
  // The sample table above loads its rows after the page, which moves everything below it.
  await expect(page.getByRole('table', { name: 'Sample games' }).getByRole('row')).toHaveCount(25);
  await list(page).scrollIntoViewIfNeeded();
  // Before hydration a grip has no mouse or key listeners yet.
  await waitForHydration(list(page).getByRole('button').first());
  await waitForHydration(tree(page).getByRole('button').first());
});

test('a list row dragged by its grip lands where it is dropped and the order saves', async ({
  page,
}) => {
  const rows = list(page).getByRole('listitem');
  const height = await rowHeight(rows);
  await drag(page, list(page).getByRole('button', { name: 'Move Racing picks' }), {
    x: 0,
    y: -3 * height,
  });
  await expect(
    page.getByText('Saved order: Racing picks, New games, Popular games, Puzzle picks'),
  ).toBeVisible();
  await expect(page.getByRole('status').getByText('Order saved')).toBeVisible();
});

test('the keyboard picks up, moves and drops a row', async ({ page }) => {
  await list(page).getByRole('button', { name: 'Move New games' }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(
    page.getByText('Saved order: Popular games, Puzzle picks, New games, Racing picks'),
  ).toBeVisible();
  await expect(list(page).getByRole('button', { name: 'Move New games' })).toBeFocused();
});

test('a tree row dragged right goes under the row above, and dragged left comes out', async ({
  page,
}) => {
  await tree(page).scrollIntoViewIfNeeded();
  // One level is 24 pixels sideways.
  await drag(
    page,
    tree(page).getByRole('button', { name: 'Move Puzzle' }),
    { x: 30, y: 0 },
    drawnAt(page, 'Puzzle', 1),
  );
  await expect(
    page.getByText('Last saved move: puzzle in action: shooter, platform, puzzle'),
  ).toBeVisible();
  await expect(tree(page).getByRole('listitem').filter({ hasText: 'Puzzle' })).toHaveAttribute(
    'data-depth',
    '1',
  );

  await drag(
    page,
    tree(page).getByRole('button', { name: 'Move Cars' }),
    { x: -40, y: 0 },
    drawnAt(page, 'Cars', 0),
  );
  await expect(
    page.getByText('Last saved move: cars in top level: action, racing, cars'),
  ).toBeVisible();
});

test('a child dragged right goes a third level down, and no further', async ({ page }) => {
  await tree(page).scrollIntoViewIfNeeded();
  // Pulled three levels right, it is drawn at the deepest level the tree allows.
  await drag(
    page,
    tree(page).getByRole('button', { name: 'Move Platform' }),
    { x: 80, y: 0 },
    drawnAt(page, 'Platform', 2),
  );
  await expect(page.getByText('Last saved move: platform in shooter: platform')).toBeVisible();
  await expect(tree(page).getByRole('listitem').filter({ hasText: 'Platform' })).toHaveAttribute(
    'data-depth',
    '2',
  );
});

test('a parent dragged up moves with its children', async ({ page }) => {
  await tree(page).scrollIntoViewIfNeeded();
  const rows = tree(page).getByRole('listitem');
  const height = await rowHeight(rows);
  // Racing (row 5 of 6) above Action (row 1): its child Cars is hidden while dragging, so four rows.
  await drag(page, tree(page).getByRole('button', { name: 'Move Racing' }), {
    x: 0,
    y: -4 * height,
  });
  await expect(
    page.getByText('Last saved move: racing in top level: racing, action, puzzle'),
  ).toBeVisible();
  await expect(rows).toHaveText(['Racing', 'Cars', 'Action', 'Shooter', 'Platform', 'Puzzle']);
});

test('a parent dragged down one row passes the next family, not its own children', async ({
  page,
}) => {
  await tree(page).scrollIntoViewIfNeeded();
  const rows = tree(page).getByRole('listitem');
  const height = await rowHeight(rows);
  // Shooter and Platform are hidden while Action is dragged, so one row down is Puzzle.
  await drag(page, tree(page).getByRole('button', { name: 'Move Action' }), { x: 0, y: height });
  await expect(
    page.getByText('Last saved move: action in top level: puzzle, action, racing'),
  ).toBeVisible();
  await expect(rows).toHaveText(['Puzzle', 'Action', 'Shooter', 'Platform', 'Racing', 'Cars']);
});

test('a failed save snaps back and shows the error', async ({ page }) => {
  await page.getByLabel('Fail the next save').check();
  await list(page).getByRole('button', { name: 'Move New games' }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(
    page.getByText('The order could not be saved right now. Please try again.'),
  ).toBeVisible();
  await expect(list(page).getByRole('listitem')).toHaveText([
    'New games',
    'Popular games',
    'Puzzle picks',
    'Racing picks',
  ]);
  await expect(
    page.getByText('Saved order: New games, Popular games, Puzzle picks, Racing picks'),
  ).toBeVisible();
});

test('the list and tree pass axe in both themes, with a row picked up', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await page.goto('/internal/gallery');
    await waitForHydration(tree(page).getByRole('button', { name: 'Move Puzzle' }));
    await tree(page).getByRole('button', { name: 'Move Puzzle' }).focus();
    await page.keyboard.press('Space');
    await expect(tree(page).getByRole('button', { name: 'Move Puzzle' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const results = await new AxeBuilder({ page }).include('#sortable-demo').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
