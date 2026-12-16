/**
 * P4-BE-11: navigation menus against a real database — items kept in the order sent, links to hidden
 * pages, categories and collections left out of the public answer, `https` only for outside links, a
 * renamed category's link following its new slug, stale edits, missing targets, audit rows, the
 * `navigation` cache refresh, the permission, and the public route closed in maintenance mode.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminNavigationMenuSchema,
  AdminPageSchema,
  dataOf,
  NavigationLinkTargetsSchema,
  ErrorBodySchema,
  PublicNavigationSchema,
  SettingsGroupSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminNavigationMenu,
  type AdminPage,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

const MenuBody = dataOf(AdminNavigationMenuSchema);
const MenusBody = z.object({ data: z.array(AdminNavigationMenuSchema) });
const PublicBody = dataOf(PublicNavigationSchema);
const PageBody = dataOf(AdminPageSchema);
const SettingsBody = dataOf(SettingsGroupSchema);
const TargetsBody = dataOf(NavigationLinkTargetsSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

beforeEach(() => {
  testApp.cacheRefreshes.length = 0;
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
  as: SignedInAdmin = admin,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    ...(method === 'GET' ? {} : { headers: as.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

function errorCode(response: Awaited<ReturnType<typeof send>>): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function publicNavigation() {
  const response = ok(await testApp.app.inject({ method: 'GET', url: '/v1/navigation' }));
  return { body: PublicBody.parse(response.json()).data, headers: response.headers };
}

async function createMenu(body: object = {}): Promise<AdminNavigationMenu> {
  const response = ok(
    await send('POST', '/v1/admin/navigation/menus', {
      key: `menu-${unique()}`,
      location: 'FOOTER',
      title: `Menu ${unique()}`,
      ...body,
    }),
    201,
  );
  return MenuBody.parse(response.json()).data;
}

function replaceItems(menu: AdminNavigationMenu, items: object[]) {
  return send('PUT', `/v1/admin/navigation/menus/${menu.id}/items`, {
    items,
    updatedAt: menu.updatedAt,
  });
}

async function setItems(menu: AdminNavigationMenu, items: object[]): Promise<AdminNavigationMenu> {
  return MenuBody.parse(ok(await replaceItems(menu, items)).json()).data;
}

async function createPage(): Promise<AdminPage> {
  const response = ok(await send('POST', '/v1/admin/pages', { title: `Page ${unique()}` }), 201);
  return PageBody.parse(response.json()).data;
}

async function publishPage(page: AdminPage): Promise<AdminPage> {
  const response = ok(
    await send('POST', `/v1/admin/pages/${page.id}/publish`, { updatedAt: page.updatedAt }),
  );
  return PageBody.parse(response.json()).data;
}

function footerSection(navigation: z.infer<typeof PublicNavigationSchema>, title: string) {
  return navigation.footer.find((section) => section.title === title);
}

describe('menus and their items', () => {
  it('keeps the items in the order sent, and the menus of a location in their order', async () => {
    const menu = await createMenu();
    const saved = await setItems(menu, [
      { label: 'Third', linkType: 'INTERNAL_PATH', target: '/games' },
      { label: 'First', linkType: 'EXTERNAL', target: 'https://example.com/a', opensNewTab: true },
      { label: 'Second', linkType: 'INTERNAL_PATH', target: '/blog?page=2' },
    ]);
    expect(saved.items.map((item) => [item.label, item.sortOrder, item.href])).toEqual([
      ['Third', 0, '/games'],
      ['First', 1, 'https://example.com/a'],
      ['Second', 2, '/blog?page=2'],
    ]);
    expect(Date.parse(saved.updatedAt)).toBeGreaterThan(Date.parse(menu.updatedAt));
    expect(testApp.cacheRefreshes).toEqual([['navigation'], ['navigation']]);

    const reordered = await setItems(saved, [
      { label: 'First', linkType: 'EXTERNAL', target: 'https://example.com/a', opensNewTab: true },
      { label: 'Second', linkType: 'INTERNAL_PATH', target: '/blog?page=2' },
      { label: 'Third', linkType: 'INTERNAL_PATH', target: '/games' },
    ]);
    expect(reordered.items.map((item) => item.label)).toEqual(['First', 'Second', 'Third']);

    const section = footerSection((await publicNavigation()).body, menu.title);
    expect(section?.links).toEqual([
      { label: 'First', href: 'https://example.com/a', icon: null, opensNewTab: true },
      { label: 'Second', href: '/blog?page=2', icon: null, opensNewTab: false },
      { label: 'Third', href: '/games', icon: null, opensNewTab: false },
    ]);

    const second = await createMenu({ title: `Second ${unique()}` });
    await setItems(second, [{ label: 'Home', linkType: 'INTERNAL_PATH', target: '/' }]);
    const titles = (await publicNavigation()).body.footer.map((entry) => entry.title);
    expect(titles.indexOf(second.title)).toBeGreaterThan(titles.indexOf(menu.title));

    const listed = MenusBody.parse(ok(await send('GET', '/v1/admin/navigation/menus')).json());
    expect(listed.data.find((entry) => entry.id === menu.id)?.items).toHaveLength(3);

    const audit = await database.client.auditLog.findMany({
      where: { entityId: menu.id },
      orderBy: { createdAt: 'asc' },
      select: { action: true },
    });
    expect(audit.map((row) => row.action)).toEqual([
      'navigation.menu_created',
      'navigation.items_replaced',
      'navigation.items_replaced',
    ]);
  });

  it('refuses outside links that are not https, and paths that are full addresses', async () => {
    const menu = await createMenu();
    for (const item of [
      { label: 'Plain', linkType: 'EXTERNAL', target: 'http://example.com' },
      { label: 'Script', linkType: 'EXTERNAL', target: 'javascript:alert(1)' },
      { label: 'Address', linkType: 'INTERNAL_PATH', target: 'https://example.com' },
      { label: 'Other host', linkType: 'INTERNAL_PATH', target: '//example.com' },
      { label: 'Not an id', linkType: 'PAGE', target: 'about-us' },
      { label: 'Bad icon', linkType: 'INTERNAL_PATH', target: '/', icon: 'rocket' },
    ]) {
      const response = await replaceItems(menu, [item]);
      expect(response.statusCode, item.label).toBe(400);
      expect(errorCode(response)).toBe('VALIDATION_ERROR');
    }
  });

  it('refuses a link to a page, category or collection that does not exist', async () => {
    const menu = await createMenu();
    const response = await replaceItems(menu, [
      { label: 'Gone', linkType: 'PAGE', target: '0196a0a0-0000-7000-8000-000000000000' },
    ]);
    expect(response.statusCode).toBe(400);
  });

  it('refuses a stale replace and a stale menu edit', async () => {
    const menu = await createMenu();
    const saved = await setItems(menu, [{ label: 'Home', linkType: 'INTERNAL_PATH', target: '/' }]);
    const staleItems = await replaceItems(menu, []);
    expect(staleItems.statusCode).toBe(409);
    expect(errorCode(staleItems)).toBe('STALE_UPDATE');
    const staleEdit = await send('PATCH', `/v1/admin/navigation/menus/${menu.id}`, {
      title: 'Late',
      updatedAt: menu.updatedAt,
    });
    expect(staleEdit.statusCode).toBe(409);
    ok(
      await send('PATCH', `/v1/admin/navigation/menus/${menu.id}`, {
        title: 'On time',
        updatedAt: saved.updatedAt,
      }),
    );
  });

  it('refuses a second menu with the same key', async () => {
    const menu = await createMenu();
    const response = await send('POST', '/v1/admin/navigation/menus', {
      key: menu.key,
      location: 'HEADER',
      title: 'Copy',
    });
    expect(response.statusCode).toBe(409);
    expect(errorCode(response)).toBe('ALREADY_EXISTS');
  });

  it('deletes a menu with its items', async () => {
    const menu = await createMenu();
    await setItems(menu, [{ label: 'Home', linkType: 'INTERNAL_PATH', target: '/' }]);
    ok(await send('DELETE', `/v1/admin/navigation/menus/${menu.id}`), 204);
    expect(await database.client.navigationItem.count({ where: { menuId: menu.id } })).toBe(0);
    expect(footerSection((await publicNavigation()).body, menu.title)).toBeUndefined();
    expect(testApp.cacheRefreshes.at(-1)).toEqual(['navigation']);
    expect((await send('DELETE', `/v1/admin/navigation/menus/${menu.id}`)).statusCode).toBe(404);
  });
});

describe('the public navigation', () => {
  it('leaves out hidden menus, hidden items, and links to an unpublished page', async () => {
    const draft = await createPage();
    const live = await publishPage(await createPage());
    const menu = await createMenu();
    const saved = await setItems(menu, [
      { label: 'Draft page', linkType: 'PAGE', target: draft.id },
      { label: 'Live page', linkType: 'PAGE', target: live.id },
      { label: 'Hidden', linkType: 'INTERNAL_PATH', target: '/games', isVisible: false },
    ]);
    expect(saved.items.map((item) => [item.href, item.targetName])).toEqual([
      [null, draft.title],
      [`/${live.slug}`, live.title],
      ['/games', null],
    ]);
    expect(footerSection((await publicNavigation()).body, menu.title)?.links).toEqual([
      { label: 'Live page', href: `/${live.slug}`, icon: null, opensNewTab: false },
    ]);

    const hiddenMenu = await createMenu({ isVisible: false });
    await setItems(hiddenMenu, [{ label: 'Home', linkType: 'INTERNAL_PATH', target: '/' }]);
    expect(footerSection((await publicNavigation()).body, hiddenMenu.title)).toBeUndefined();

    const empty = await createMenu();
    await setItems(empty, [{ label: 'Draft', linkType: 'PAGE', target: draft.id }]);
    expect(footerSection((await publicNavigation()).body, empty.title)).toBeUndefined();
  });

  it('follows a renamed category to its new slug and drops a hidden one', async () => {
    const id = unique();
    const category = await database.client.category.create({
      data: { slug: `nav-category-${id}`, name: `Nav category ${id}` },
    });
    const menu = await createMenu({ location: 'SIDEBAR' });
    await setItems(menu, [
      { label: 'Puzzles', linkType: 'CATEGORY', target: category.id, icon: 'games' },
    ]);
    const before = (await publicNavigation()).body.main;
    expect(before).toContainEqual({
      label: 'Puzzles',
      href: `/category/nav-category-${id}`,
      icon: 'games',
      opensNewTab: false,
    });

    const renamed = ok(
      await send('PATCH', `/v1/admin/categories/${category.id}`, {
        slug: `renamed-${id}`,
        updatedAt: category.updatedAt.toISOString(),
      }),
    );
    const after = (await publicNavigation()).body.main;
    expect(after.find((link) => link.label === 'Puzzles')?.href).toBe(`/category/renamed-${id}`);

    const updatedAt = z.object({ data: z.object({ updatedAt: z.string() }) }).parse(renamed.json())
      .data.updatedAt;
    ok(await send('PATCH', `/v1/admin/categories/${category.id}`, { isVisible: false, updatedAt }));
    expect((await publicNavigation()).body.main.map((link) => link.label)).not.toContain('Puzzles');
  });

  it('links a published collection and leaves out a draft one', async () => {
    const id = unique();
    const published = await database.client.collection.create({
      data: {
        slug: `nav-live-${id}`,
        title: `Live ${id}`,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    const draft = await database.client.collection.create({
      data: { slug: `nav-draft-${id}`, title: `Draft ${id}` },
    });
    const menu = await createMenu({ location: 'HEADER' });
    await setItems(menu, [
      { label: `Live ${id}`, linkType: 'COLLECTION', target: published.id },
      { label: `Draft ${id}`, linkType: 'COLLECTION', target: draft.id },
    ]);
    const labels = (await publicNavigation()).body.header.map((link) => [link.label, link.href]);
    expect(labels).toContainEqual([`Live ${id}`, `/collection/nav-live-${id}`]);
    expect(labels.map(([label]) => label)).not.toContain(`Draft ${id}`);
  });

  it('serves the Redis copy until a change refreshes navigation', async () => {
    const live = await publishPage(await createPage());
    const menu = await createMenu();
    await setItems(menu, [{ label: 'Before', linkType: 'PAGE', target: live.id }]);
    expect(footerSection((await publicNavigation()).body, menu.title)?.links[0]?.label).toBe(
      'Before',
    );

    // A change that skips the API refreshes nothing, so the cached answer stays.
    await database.client.navigationItem.updateMany({
      where: { menuId: menu.id },
      data: { label: 'Changed in the database' },
    });
    expect(footerSection((await publicNavigation()).body, menu.title)?.links[0]?.label).toBe(
      'Before',
    );

    // Unpublishing the linked page through the API refreshes `navigation`: the cached answer is dropped.
    const page = await database.client.contentPage.findUniqueOrThrow({ where: { id: live.id } });
    ok(
      await send('POST', `/v1/admin/pages/${live.id}/unpublish`, {
        updatedAt: page.updatedAt.toISOString(),
      }),
    );
    expect(testApp.cacheRefreshes.at(-1)).toContain('navigation');
    expect(footerSection((await publicNavigation()).body, menu.title)).toBeUndefined();
  });

  it('is cached for a minute', async () => {
    const { headers } = await publicNavigation();
    expect(headers['cache-control']).toBe('public, max-age=60');
  });

  it('is closed in maintenance mode', async () => {
    const current = SettingsBody.parse(
      ok(await send('GET', '/v1/admin/settings/maintenance')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        updatedAt: current.updatedAt,
        values: { ...current.values, isEnabled: true },
      }),
    );
    const closed = await testApp.app.inject({ method: 'GET', url: '/v1/navigation' });
    expect(closed.statusCode).toBe(503);
    const saved = SettingsBody.parse(
      ok(await send('GET', '/v1/admin/settings/maintenance')).json(),
    ).data;
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        updatedAt: saved.updatedAt,
        values: { ...saved.values, isEnabled: false },
      }),
    );
  });
});

describe('the link targets of the picker', () => {
  it('lists categories, pages and collections by name, with where each leads or null when not public', async () => {
    const id = unique();
    // Through the API, so the cached public category tree is refreshed and knows it.
    const shown = z.object({ data: z.object({ id: z.string() }) }).parse(
      ok(
        await send('POST', '/v1/admin/categories', {
          name: `Pick shown ${id}`,
          slug: `pick-shown-${id}`,
        }),
        201,
      ).json(),
    ).data;
    const hidden = await database.client.category.create({
      data: { slug: `pick-hidden-${id}`, name: `Pick hidden ${id}`, isVisible: false },
    });
    const deleted = await database.client.category.create({
      data: { slug: `pick-gone-${id}`, name: `Pick gone ${id}`, deletedAt: new Date() },
    });
    const draft = await createPage();
    const live = await publishPage(await createPage());
    const collection = await database.client.collection.create({
      data: { slug: `pick-draft-${id}`, title: `Pick draft ${id}` },
    });
    const manager = await loginAsAdmin(database.client, { permissions: ['navigation.manage'] });

    const response = ok(await send('GET', '/v1/admin/navigation/link-targets', undefined, manager));
    const targets = TargetsBody.parse(response.json()).data;
    expect(targets.categories).toContainEqual({
      id: shown.id,
      name: `Pick shown ${id}`,
      href: `/category/pick-shown-${id}`,
    });
    expect(targets.categories).toContainEqual({
      id: hidden.id,
      name: `Pick hidden ${id}`,
      href: null,
    });
    expect(targets.categories.map((target) => target.id)).not.toContain(deleted.id);
    expect(targets.pages).toContainEqual({ id: draft.id, name: draft.title, href: null });
    expect(targets.pages).toContainEqual({ id: live.id, name: live.title, href: `/${live.slug}` });
    expect(targets.collections).toContainEqual({
      id: collection.id,
      name: `Pick draft ${id}`,
      href: null,
    });
  });
});

describe('permissions', () => {
  it('needs navigation.manage for every admin route', async () => {
    const other = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    const menu = await createMenu();
    expect((await send('GET', '/v1/admin/navigation/menus', undefined, other)).statusCode).toBe(
      403,
    );
    expect(
      (
        await send(
          'POST',
          '/v1/admin/navigation/menus',
          { key: `k-${unique()}`, location: 'FOOTER', title: 'No' },
          other,
        )
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await send(
          'PUT',
          `/v1/admin/navigation/menus/${menu.id}/items`,
          { items: [], updatedAt: menu.updatedAt },
          other,
        )
      ).statusCode,
    ).toBe(403);
    expect(
      (await send('DELETE', `/v1/admin/navigation/menus/${menu.id}`, undefined, other)).statusCode,
    ).toBe(403);
    expect(
      (await send('GET', '/v1/admin/navigation/link-targets', undefined, other)).statusCode,
    ).toBe(403);
    const manager = await loginAsAdmin(database.client, { permissions: ['navigation.manage'] });
    ok(await send('GET', '/v1/admin/navigation/menus', undefined, manager));
  });
});
