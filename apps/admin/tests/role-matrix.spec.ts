/**
 * The role matrix (kyp/adminpanel/testing.md section 4): P1-AD-21, grown by every phase to its screens and
 * API reads, and completed by P8-AD-01. One admin per built-in role, and one holding a custom role with a
 * single permission (made through the API for this file and deleted afterwards), signs in (with a
 * two-factor code) and the tables in `support/panel-routes.ts` say what it may open: every panel route,
 * the gated buttons on the screens it opens, the API reads, and one state-changing API call per
 * permission, which must answer `403` when the role lacks it. The tables are data written by hand, not read
 * from the code, so a wrong permission in the code fails here; a route folder with no row fails too.
 */
import { randomBytes } from 'node:crypto';

import type { APIResponse, Browser, Locator, Page } from '@playwright/test';
import { PERMISSION_KEYS } from '@zappyo/validation';
import pg from 'pg';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { csrfToken } from './support/categories';
import { expect, test } from './support/fixtures';
import {
  ADS_MANAGERS,
  ADS_VIEWERS,
  ANALYTICS_VIEWERS,
  API_READS,
  API_WRITES,
  appRoutePatterns,
  AUDIT_VIEWERS,
  BUILT_IN_ROLES,
  CATEGORY_MANAGERS,
  COLLECTION_MANAGERS,
  CONTACT_MANAGERS,
  CONTENT_MANAGERS,
  CUSTOM_ROLE,
  CUSTOM_ROLE_PERMISSION,
  GAME_CREATORS,
  GAME_DELETERS,
  GAME_EDITORS,
  GAME_VIEWERS,
  HOMEPAGE_MANAGERS,
  MANAGERS,
  mayOpen,
  MEDIA_MANAGERS,
  PANEL_ROUTES,
  REPORT_MANAGERS,
  ROLES,
  routePattern,
  SEO_MANAGERS,
  SETTINGS_MANAGERS,
  SIGN_IN_ROUTES,
  SUBMISSION_REVIEWERS,
  SUBMISSION_VIEWERS,
  TAG_MANAGERS,
  UNKNOWN_ID,
  WRITE_PERMISSIONS_CHECKED_BY_SERVICES,
  type RoleKey,
} from './support/panel-routes';
import { requiredEnv } from './support/test-env';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

/** A sidebar item that can carry a count badge: its name, then "3 (3 waiting)" when work waits. */
function counted(label: string): RegExp {
  return new RegExp(`^${label}(\\d+\\+? \\(\\d+ waiting\\))?$`);
}

/** The sidebar of each role: the items its permissions allow, in the sidebar's order. */
function sidebarOf(role: RoleKey): Array<string | RegExp> {
  const has = (roles: readonly RoleKey[]): boolean => roles.includes(role);
  return [
    ...(has(BUILT_IN_ROLES) ? ['Dashboard'] : []),
    ...(has(GAME_VIEWERS) ? ['Games'] : []),
    ...(has(CATEGORY_MANAGERS) ? ['Categories'] : []),
    ...(has(TAG_MANAGERS) ? ['Tags'] : []),
    ...(has(COLLECTION_MANAGERS) ? ['Collections'] : []),
    ...(has(MEDIA_MANAGERS) ? ['Media'] : []),
    ...(has(SUBMISSION_VIEWERS) ? [counted('Submissions'), 'Developers'] : []),
    ...(has(HOMEPAGE_MANAGERS) ? ['Homepage'] : []),
    ...(has(CONTENT_MANAGERS)
      ? [
          'Navigation',
          'Pages',
          'Blog posts',
          'Blog categories',
          'Blog tags',
          'Blog authors',
          'FAQs',
        ]
      : []),
    ...(has(SEO_MANAGERS)
      ? ['SEO settings', 'Redirects', 'Robots and sitemap', 'Missing metadata', 'Broken links']
      : []),
    ...(has(ADS_VIEWERS)
      ? ['Ads overview', 'Ad providers', 'Placements', 'Ad units', 'Campaigns']
      : []),
    ...(has(ADS_MANAGERS) ? ['Ad rules', 'ads.txt', 'Consent'] : []),
    ...(has(ADS_VIEWERS) ? ['Ad reports'] : []),
    ...(has(ANALYTICS_VIEWERS) ? ['Analytics'] : []),
    ...(has(CONTACT_MANAGERS) ? [counted('Contact messages')] : []),
    ...(has(REPORT_MANAGERS) ? [counted('Game reports')] : []),
    ...(has(MANAGERS) ? ['Admin users', 'Roles'] : []),
    ...(has(SETTINGS_MANAGERS) ? ['Settings', 'Feature flags'] : []),
    ...(has(GAME_VIEWERS) ? ['Jobs'] : []),
    ...(has(SETTINGS_MANAGERS) ? ['Storage'] : []),
    ...(has(AUDIT_VIEWERS) ? ['Audit log'] : []),
  ];
}

/** The roles without `builds.upload` that open a game's Builds tab: they read a note instead. */
const BUILD_TAB_READERS: readonly RoleKey[] = GAME_VIEWERS.filter(
  (role) => !GAME_EDITORS.includes(role),
);

/**
 * A button, link or note on a screen that shows only with a permission (kyp/adminpanel/
 * roles-and-permissions.md section 3). Each role that may open the route sees it exactly when it is in
 * `allowed`.
 */
type GatedControl = {
  route: string;
  name: string;
  find: (page: Page) => Locator;
  allowed: readonly RoleKey[];
};

const GATED_CONTROLS: readonly GatedControl[] = [
  {
    route: '/',
    name: 'the dashboard numbers (dashboard.view)',
    find: (page) => page.getByRole('heading', { level: 2, name: 'Games and builds' }),
    allowed: BUILT_IN_ROLES,
  },
  {
    route: '/games',
    name: 'New game (games.create)',
    find: (page) => page.getByRole('main').getByRole('link', { name: 'New game' }),
    allowed: GAME_CREATORS,
  },
  {
    route: '/games',
    name: 'Bin (games.delete)',
    find: (page) => page.getByRole('main').getByRole('link', { name: 'Bin', exact: true }),
    allowed: GAME_DELETERS,
  },
  {
    route: '/games',
    name: 'Change the order (games.edit)',
    find: (page) => page.getByRole('button', { name: 'Change the order' }),
    allowed: GAME_EDITORS,
  },
  {
    route: '/games/:game/publication',
    name: 'the status actions (games.edit, games.publish)',
    find: (page) => page.getByRole('group', { name: 'Status actions' }),
    allowed: GAME_EDITORS,
  },
  {
    route: '/games/:game/publication',
    name: 'Duplicate (games.create)',
    find: (page) => page.getByRole('button', { name: 'Duplicate' }),
    allowed: GAME_CREATORS,
  },
  {
    route: '/games/:game/publication',
    name: 'Move to bin (games.delete)',
    find: (page) => page.getByRole('button', { name: 'Move to bin' }),
    allowed: GAME_DELETERS,
  },
  {
    route: '/games/:game/builds',
    name: 'Choose ZIP file (builds.upload)',
    find: (page) => page.getByRole('button', { name: 'Choose ZIP file' }),
    allowed: GAME_EDITORS,
  },
  {
    route: '/games/:game/builds',
    name: 'the note that uploading needs a permission',
    find: (page) => page.getByText('Uploading a build needs the Upload builds permission.'),
    allowed: BUILD_TAB_READERS,
  },
  {
    route: '/submissions/:submission',
    name: 'Approve (submissions.review)',
    find: (page) => page.getByRole('button', { name: 'Approve' }),
    allowed: SUBMISSION_REVIEWERS,
  },
  {
    route: '/ads',
    name: 'Change in Ad rules (ads.manage)',
    find: (page) => page.getByRole('link', { name: 'Change in Ad rules' }),
    allowed: ADS_MANAGERS,
  },
  {
    route: '/ads/placements',
    name: 'New placement (ads.manage)',
    find: (page) => page.getByRole('button', { name: 'New placement' }),
    allowed: ADS_MANAGERS,
  },
];

/** The `id` of the first item of a list answer, or `null`. */
function firstIdOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('data' in body)) {
    return null;
  }
  const items: unknown = body.data;
  const first: unknown = Array.isArray(items) ? items[0] : undefined;
  if (typeof first !== 'object' || first === null || !('id' in first)) {
    return null;
  }
  return typeof first.id === 'string' ? first.id : null;
}

/** A role id for `:role`, read with the session of an admin who may read roles. */
async function someRoleId(page: Page): Promise<string> {
  const response = await page.request.get('/api/v1/admin/roles?page=1&pageSize=1');
  return firstIdOf(await response.json()) ?? UNKNOWN_ID;
}

interface Seeded {
  gameId: string;
  buildId: string;
  categoryId: string;
  collectionId: string;
  pageId: string;
  postId: string;
  developerId: string;
  submissionId: string;
}

let seeded: Seeded;

/** The custom role made for this worker: its id (to delete it) and key (to give it to an admin). */
let customRole: { id: string; key: string };

/** Runs SQL on the test database. */
async function withDatabase<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: requiredEnv('DATABASE_URL') });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/**
 * A draft game with a READY build, a category, a draft collection, a draft CMS page, a draft blog post and
 * a developer's submission waiting for review (without files), for the routes that name one.
 */
async function seedItems(): Promise<Seeded> {
  const key = randomBytes(4).toString('hex');
  return withDatabase(async (client) => {
    const game = await client.query<{ id: string }>(
      `insert into games (id, game_key, slug, title, integration_method, updated_at)
       values (uuidv7(), $1, $2, 'Role matrix game', 'ZIP_UPLOAD', now()) returning id`,
      [`rm${key}`, `role-matrix-${key}`],
    );
    const gameId = game.rows[0]?.id ?? '';
    const build = await client.query<{ id: string }>(
      `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point, updated_at)
       values (uuidv7(), $1, 1, 'READY', $2, 'index.html', now()) returning id`,
      [gameId, `games/rm${key}/builds/`],
    );
    const category = await client.query<{ id: string }>(
      `insert into categories (id, slug, name, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const collection = await client.query<{ id: string }>(
      `insert into collections (id, slug, title, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const contentPage = await client.query<{ id: string }>(
      `insert into content_pages (id, slug, title, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const post = await client.query<{ id: string }>(
      `insert into blog_posts (id, slug, title, updated_at)
       values (uuidv7(), $1, $2, now()) returning id`,
      [`role-matrix-${key}`, `Role matrix ${key}`],
    );
    const developer = await client.query<{ id: string }>(
      `insert into developers (id, name, email, is_email_verified, email_verified_at, updated_at)
       values (uuidv7(), $1, $2, true, now(), now()) returning id`,
      [`Role matrix ${key}`, `role-matrix-${key}@example.test`],
    );
    const developerId = developer.rows[0]?.id ?? '';
    const submission = await client.query<{ id: string }>(
      `insert into game_submissions (id, developer_id, status, game_title, description, game_type,
                                     has_distribution_rights, accepted_terms_at,
                                     accepted_terms_version, email_verified_at, idempotency_key,
                                     updated_at)
       values (uuidv7(), $1, 'PENDING_REVIEW', $2, 'A role matrix submission.', 'HTML5', true,
               now(), 'developer-terms@r1', now(), gen_random_uuid(), now())
       returning id`,
      [developerId, `Role matrix ${key}`],
    );
    return {
      gameId,
      buildId: build.rows[0]?.id ?? '',
      developerId,
      submissionId: submission.rows[0]?.id ?? '',
      categoryId: category.rows[0]?.id ?? '',
      collectionId: collection.rows[0]?.id ?? '',
      pageId: contentPage.rows[0]?.id ?? '',
      postId: post.rows[0]?.id ?? '',
    };
  });
}

const CreatedRoleSchema = z.object({ data: z.object({ id: z.string(), key: z.string() }) });

/** A Super Admin's signed-in page, for the calls only a Super Admin may make. */
async function asSuperAdmin<T>(browser: Browser, work: (page: Page) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ baseURL: ADMIN_TEST_ORIGIN });
  try {
    await signInThroughApi(context, await createTestAdmin({ roles: ['super-admin'] }));
    return await work(await context.newPage());
  } finally {
    await context.close();
  }
}

test.beforeAll(async ({ browser }) => {
  seeded = await seedItems();
  customRole = await asSuperAdmin(browser, async (page) => {
    const response = await page.request.post('/api/v1/admin/roles', {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
      data: {
        name: `E2E tags only ${randomBytes(4).toString('hex')}`,
        description: 'Made by the role matrix test; deleted when it ends.',
        permissions: [CUSTOM_ROLE_PERMISSION],
      },
    });
    expect(response.status()).toBe(201);
    return CreatedRoleSchema.parse(await response.json()).data;
  });
});

test.afterAll(async ({ browser }) => {
  await withDatabase(async (client) => {
    await client.query('delete from games where id = $1', [seeded.gameId]);
    await client.query('delete from categories where id = $1', [seeded.categoryId]);
    await client.query('delete from collections where id = $1', [seeded.collectionId]);
    await client.query('delete from content_pages where id = $1', [seeded.pageId]);
    await client.query('delete from blog_posts where id = $1', [seeded.postId]);
    await client.query('delete from game_submissions where id = $1', [seeded.submissionId]);
    await client.query('delete from developers where id = $1', [seeded.developerId]);
    // A role someone holds cannot be deleted: the test admins that held it give it back first.
    await client.query('delete from admin_user_roles where role_id = $1', [customRole.id]);
  });
  await asSuperAdmin(browser, async (page) => {
    const response = await page.request.delete(`/api/v1/admin/roles/${customRole.id}`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    });
    expect(response.status()).toBe(204);
  });
});

/** Puts the seeded ids in a route. */
function withSeeded(route: string): string {
  return route
    .replace(':game', seeded.gameId)
    .replace(':build', seeded.buildId)
    .replace(':category', seeded.categoryId)
    .replace(':collection', seeded.collectionId)
    .replace(':page', seeded.pageId)
    .replace(':post', seeded.postId)
    .replace(':submission', seeded.submissionId);
}

/** The role keys the test admin of `role` holds. */
function roleKeysOf(role: RoleKey): string[] {
  return role === CUSTOM_ROLE ? [customRole.key] : [role];
}

/** Opens every panel route and checks the role lands where the table says. */
async function checkPanelRoutes(
  page: Page,
  role: RoleKey,
  fill: (route: string) => string,
): Promise<void> {
  for (const row of PANEL_ROUTES) {
    const route = fill(row.route);
    await page.goto(route);
    const heading = page.getByRole('heading', { level: 1 });
    if (mayOpen(row, role)) {
      await expect(page, route).toHaveURL(fill(row.landsOn ?? row.route));
      await expect(heading, route).toBeVisible();
      if (row.route !== '/no-access') {
        await expect(heading, route).not.toHaveText('You do not have access to this page');
      }
    } else {
      await expect(page, route).toHaveURL('/no-access');
      await expect(heading, route).toHaveText('You do not have access to this page');
    }
  }
}

/** Checks each gated control on the screens the role may open. */
async function checkGatedControls(
  page: Page,
  role: RoleKey,
  fill: (route: string) => string,
): Promise<void> {
  for (const control of GATED_CONTROLS) {
    const row = PANEL_ROUTES.find((candidate) => candidate.route === control.route);
    if (row === undefined || !mayOpen(row, role)) {
      continue;
    }
    await page.goto(fill(control.route));
    // The screen has loaded its data once nothing waits any more.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    const expected = control.allowed.includes(role) ? 1 : 0;
    await expect(control.find(page), `${role}: ${control.name}`).toHaveCount(expected);
  }
}

/**
 * Sends one API request, waiting out the admin rate limit when it answers 429. A role's session opens
 * every screen before these calls, which can pass the real limit of 600 calls a minute per session
 * (`global-admin`) in a slower browser; this matrix checks permissions, not the limit
 * (`rate-limiter.integration.test.ts` does).
 */
async function sendPastRateLimit(send: () => Promise<APIResponse>): Promise<APIResponse> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await send();
    if (response.status() !== 429 || attempt === 3) {
      return response;
    }
    const seconds = Number(response.headers()['retry-after'] ?? '30');
    await new Promise((resolve) => setTimeout(resolve, Math.min(seconds, 60) * 1000));
  }
}

/** Calls every API read and state-changing route with the role's own session. */
async function checkApi(page: Page, role: RoleKey, fill: (route: string) => string): Promise<void> {
  for (const row of API_READS) {
    const route = fill(row.route);
    const response = await sendPastRateLimit(() => page.request.get(route));
    expect(response.status(), `${role} GET ${route}`).toBe(mayOpen(row, role) ? 200 : 403);
  }
  const headers = { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
  for (const row of API_WRITES) {
    const response = await sendPastRateLimit(() =>
      page.request.fetch(row.route, {
        method: row.method,
        headers,
        ...(row.method === 'DELETE' ? {} : { data: {} }),
      }),
    );
    const label = `${role} ${row.method} ${row.route}`;
    if (row.allowed.includes(role)) {
      // Allowed: refused for the missing item or the empty body, never for the permission.
      expect(response.status(), label).toBeGreaterThanOrEqual(400);
      expect(response.status(), label).toBeLessThan(500);
      expect([401, 403], label).not.toContain(response.status());
    } else {
      expect(response.status(), label).toBe(403);
    }
  }
}

for (const role of ROLES) {
  test(`role matrix: ${role}`, async ({ page, signInAs }) => {
    // Each role visits every panel route (over 120 since Phase 7), each a page load, then the gated screens.
    test.setTimeout(360_000);
    const admin = await signInAs({ roles: roleKeysOf(role), twoFactor: true });
    // A role id that exists, so an allowed editor shows the role and not "does not exist".
    const roleId = MANAGERS.includes(role) ? await someRoleId(page) : UNKNOWN_ID;
    const fill = (route: string): string =>
      withSeeded(route.replace(':me', admin.id).replace(':role', roleId));

    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveText(
      sidebarOf(role),
    );
    await checkPanelRoutes(page, role, fill);
    await checkGatedControls(page, role, fill);
    await checkApi(page, role, fill);
  });
}

test('every route folder of the app has a row in the matrix', () => {
  const inMatrix = new Set(
    [...PANEL_ROUTES.map((row) => row.route), ...SIGN_IN_ROUTES].map(routePattern),
  );
  const missing = appRoutePatterns().filter((route) => !inMatrix.has(route));
  expect(missing, 'routes with no row in tests/support/panel-routes.ts').toEqual([]);
  // And no row names a route the app does not have.
  const inApp = new Set(appRoutePatterns());
  const unknown = [...inMatrix].filter((route) => !inApp.has(route));
  expect(unknown, 'rows for routes the app does not have').toEqual([]);
});

test('every permission that changes something has a state-changing call in the matrix', () => {
  const covered = new Set<string>([
    ...API_WRITES.map((row) => row.permission),
    ...WRITE_PERMISSIONS_CHECKED_BY_SERVICES,
  ]);
  const readOnly = (key: string): boolean => key.endsWith('.view');
  expect(PERMISSION_KEYS.filter((key) => !readOnly(key) && !covered.has(key))).toEqual([]);
});

test('a signed-out browser is sent to sign-in from every panel route, and the API answers 401', async ({
  page,
}) => {
  const someId = UNKNOWN_ID;
  for (const row of PANEL_ROUTES) {
    const route = withSeeded(row.route.replace(':me', someId).replace(':role', someId));
    await page.goto(route);
    // The dashboard is where sign-in goes anyway, so it needs no `next`.
    const signIn = route === '/' ? '/login' : `/login?next=${encodeURIComponent(route)}`;
    await expect(page, route).toHaveURL(signIn);
  }
  for (const row of API_READS) {
    const route = withSeeded(row.route.replace(':me', someId));
    const response = await page.request.get(route);
    expect(response.status(), route).toBe(401);
  }
  for (const row of API_WRITES) {
    const response = await page.request.fetch(row.route, {
      method: row.method,
      headers: { origin: ADMIN_TEST_ORIGIN },
    });
    expect(response.status(), `${row.method} ${row.route}`).toBe(401);
  }
  for (const route of SIGN_IN_ROUTES) {
    await page.goto(route);
    await expect(page, route).toHaveURL(route);
  }
});
