/**
 * P1-AD-21: axe on every Phase 1 screen, the Phase 3 screens (P3-AD-09), the Phase 4 content and SEO
 * screens (P4-AD-17) and the Phase 6 inboxes, developers, submissions queue and settings (P6-AD-02,
 * P6-AD-06 to P6-AD-11) and the Phase 7 analytics reports, settings and System screens (P7-AD-03 to P7-AD-10), in both themes (kyp/adminpanel/testing.md section 5), with its data loaded. The
 * feature specs also scan their own screens and dialogs; this file makes sure no screen is missed. A new
 * screen adds a row.
 */
import type { Page } from '@playwright/test';
import pg from 'pg';
import { z } from 'zod';

import { resetSignInLimits, type TestAdmin } from './support/admin-accounts';
import { csrfToken } from './support/categories';
import {
  axeViolations,
  expect,
  setTheme,
  test,
  THEMES,
  waitForSettledPage,
} from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';
import { requiredEnv } from './support/test-env';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

/** Checks the page in each theme. */
async function expectNoViolations(page: Page): Promise<void> {
  await waitForSettledPage(page);
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await waitForSettledPage(page);
    expect(await axeViolations(page), `${page.url()} in the ${theme} theme`).toEqual([]);
  }
}

/** Screens of a signed-in Super Admin. `:me` is their own account, `:role` the first role. */
const PANEL_SCREENS = [
  '/',
  '/account',
  '/account/two-factor',
  '/no-access',
  '/system/admin-users',
  '/system/admin-users/new',
  '/system/admin-users/:me',
  '/system/roles',
  '/system/roles/new',
  '/system/roles/:role',
  // Phase 3 (P3-AD-09): the screens that decide what the public site shows.
  '/homepage',
  '/collections',
  '/collections/new',
  '/system/settings/players',
  // Phase 4 (P4-AD-17): the content and SEO screens. `:page`, `:post` and `:game` are a CMS page, a blog
  // post and a game made for the test.
  '/seo/settings',
  '/seo/redirects',
  '/seo/robots',
  '/seo/missing-metadata',
  '/seo/broken-links',
  '/pages',
  '/pages/new',
  '/pages/:page',
  '/pages/:page/revisions',
  '/blog/posts',
  '/blog/posts/new',
  '/blog/posts/:post',
  '/blog/posts/:post/revisions',
  '/blog/categories',
  '/blog/tags',
  '/blog/authors',
  '/faqs',
  '/navigation',
  '/games/:game/seo',
  // Phase 6: the inboxes, the developers list and the new settings groups. A developer's own page and an
  // open drawer are scanned by developers.spec.ts and inboxes.spec.ts, with the data they make; a
  // submission's review screen, dialogs and preview by submissions.spec.ts.
  '/submissions',
  '/inbox/contact',
  '/inbox/game-reports',
  '/developers',
  '/system/settings/submissions',
  '/system/settings/email',
  '/system/settings/contact',
  // Phase 7 (P7-AD-03 to P7-AD-10). Branding waits for its API route (P7-AD-11); the game Analytics tab
  // is scanned by analytics-reports.spec.ts with the numbers it seeds.
  '/analytics',
  '/analytics/games',
  '/analytics/errors',
  '/analytics/categories',
  '/analytics/search',
  '/analytics/devices',
  '/analytics/traffic-sources',
  '/system/settings/general',
  '/system/settings/maintenance',
  '/system/settings/uploads',
  '/system/settings/player-defaults',
  '/system/settings/analytics',
  '/system/feature-flags',
  '/system/jobs',
  '/system/jobs/failed-uploads',
  '/system/storage',
  '/system/audit-log',
  '/a-page-that-does-not-exist',
];

const SIGNED_OUT_SCREENS = [
  '/login',
  '/forgot-password',
  `/reset-password?token=${'x'.repeat(32)}`,
];

async function firstRoleId(page: Page): Promise<string> {
  await page.goto('/system/roles');
  const href = await page.getByRole('table').getByRole('link').first().getAttribute('href');
  return (href ?? '').split('/').pop() ?? '';
}

const CreatedSchema = z.object({ data: z.object({ id: z.string() }) });

/** The CMS pages and blog posts made for the screens, removed after each test. */
const madeContent: { pages: string[]; posts: string[] } = { pages: [], posts: [] };

/** A draft CMS page or blog post with a heading and a paragraph, made through the API. */
async function createContent(page: Page, kind: 'pages' | 'posts'): Promise<string> {
  const path = kind === 'pages' ? '/api/v1/admin/pages' : '/api/v1/admin/blog/posts';
  const title = `Axe ${kind} ${String(Date.now())}`;
  const response = await page.request.post(path, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { title, contentHtml: '<h2>About</h2><p>Some words to read.</p>' },
  });
  expect(response.status(), await response.text()).toBe(201);
  const { id } = CreatedSchema.parse(await response.json()).data;
  madeContent[kind].push(id);
  return id;
}

/** The screen's address, with the ids it names made first. */
async function routeFor(page: Page, screen: string, admin: TestAdmin): Promise<string> {
  let route = screen.replace(':me', admin.id);
  if (route.includes(':role')) {
    route = route.replace(':role', await firstRoleId(page));
  }
  if (route.includes(':page')) {
    route = route.replace(':page', await createContent(page, 'pages'));
  }
  if (route.includes(':post')) {
    route = route.replace(':post', await createContent(page, 'posts'));
  }
  if (route.includes(':game')) {
    route = route.replace(
      ':game',
      (await createTestGame(page, `Axe Game ${String(Date.now())}`, [])).id,
    );
  }
  return route;
}

test.afterEach(deleteTestGames);

test.afterEach(async () => {
  if (madeContent.pages.length === 0 && madeContent.posts.length === 0) {
    return;
  }
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    await client.query('delete from content_pages where id = any($1::uuid[])', [madeContent.pages]);
    await client.query('delete from blog_posts where id = any($1::uuid[])', [madeContent.posts]);
  } finally {
    await client.end();
  }
  madeContent.pages = [];
  madeContent.posts = [];
});

for (const screen of PANEL_SCREENS) {
  test(`axe: ${screen}`, async ({ page, signInAs }) => {
    const admin = await signInAs();
    await page.goto(await routeFor(page, screen, admin));
    await expectNoViolations(page);
  });
}

for (const screen of SIGNED_OUT_SCREENS) {
  test(`axe, signed out: ${screen}`, async ({ page }) => {
    await page.goto(screen);
    await expectNoViolations(page);
  });
}

test('axe, signed out: /login/two-factor', async ({ page, signInAs, context }) => {
  // The admin is made through the fixture, then the browser signs in with the form to reach the code step.
  const admin = await signInAs({ twoFactor: true });
  await context.clearCookies();
  await resetSignInLimits();
  await page.goto('/login');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/login/two-factor');
  await expectNoViolations(page);
});
