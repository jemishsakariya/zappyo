/**
 * P4-BE-10: FAQs against a real database — the scope and owner rules, questions kept in order, hidden groups
 * and questions absent from the public answers, sanitised answers, stale edits, audit rows, the game and
 * category pages' FAQ groups with the cache refresh of that page only, category merge and delete, and who
 * may change which groups.
 */
import { randomBytes } from 'node:crypto';

import { findUnsafeRichText, HOSTILE_RICH_TEXT } from '@zappyo/test-fixtures';
import {
  AdminFaqGroupSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  PublicCategorySchema,
  PublicFaqGroupSchema,
  PublicGameSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminFaqGroup,
  type PermissionKey,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

const GroupBody = dataOf(AdminFaqGroupSchema);
const GroupsBody = listOf(AdminFaqGroupSchema);
const PublicFaqsBody = dataOf(z.array(PublicFaqGroupSchema));
const GameBody = dataOf(PublicGameSchema);
const CategoryBody = dataOf(PublicCategorySchema);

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

async function createGroup(body: object, as: SignedInAdmin = admin): Promise<AdminFaqGroup> {
  const response = await send('POST', '/v1/admin/faq-groups', body, as);
  expect(response.statusCode, response.body).toBe(201);
  return GroupBody.parse(response.json()).data;
}

async function addFaq(
  groupId: string,
  body: { question: string; answerHtml?: string; isVisible?: boolean },
  as: SignedInAdmin = admin,
): Promise<AdminFaqGroup> {
  const response = await send(
    'POST',
    `/v1/admin/faq-groups/${groupId}/faqs`,
    { answerHtml: `<p>Answer to ${body.question}</p>`, ...body },
    as,
  );
  expect(response.statusCode, response.body).toBe(201);
  return GroupBody.parse(response.json()).data;
}

async function publicGlobalFaqs(titles: readonly string[]) {
  const response = await testApp.app.inject({ method: 'GET', url: '/v1/faqs?scope=GLOBAL' });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toBe('public, max-age=60');
  return PublicFaqsBody.parse(response.json()).data.filter((group) => titles.includes(group.title));
}

async function createCategory(options: { isVisible?: boolean } = {}) {
  const id = unique();
  return database.client.category.create({
    data: { slug: `category-${id}`, name: `Category ${id}`, ...options },
  });
}

async function createPublicGame(categoryId: string) {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
  });
  const response = await send('POST', `/v1/admin/games/${game.id}/publish`);
  expect(response.statusCode, response.body).toBe(200);
  return game;
}

function errorCodeOf(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

describe('scope rules', () => {
  it('needs the owner the scope names, and an owner that exists', async () => {
    const category = await createCategory();
    const deleted = await database.client.category.create({
      data: { slug: `category-${unique()}`, name: 'Gone', deletedAt: new Date() },
    });
    const game = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId: category.id,
    });
    const refused = [
      { scope: 'GLOBAL', gameId: game.id },
      { scope: 'DEVELOPER', categoryId: category.id },
      { scope: 'GAME' },
      { scope: 'GAME', gameId: game.id, categoryId: category.id },
      { scope: 'CATEGORY', gameId: game.id },
    ];
    for (const body of refused) {
      const response = await send('POST', '/v1/admin/faq-groups', { ...body, title: 'Help' });
      expect(response.statusCode, JSON.stringify(body)).toBe(400);
    }
    const missing = await send('POST', '/v1/admin/faq-groups', {
      scope: 'GAME',
      gameId: '01937f6a-1b2c-7d3e-8f40-123456789abc',
      title: 'Help',
    });
    expect(missing.statusCode).toBe(400);
    const gone = await send('POST', '/v1/admin/faq-groups', {
      scope: 'CATEGORY',
      categoryId: deleted.id,
      title: 'Help',
    });
    expect(gone.statusCode).toBe(400);

    const gameGroup = await createGroup({ scope: 'GAME', gameId: game.id, title: 'About' });
    expect(gameGroup).toMatchObject({
      scope: 'GAME',
      gameId: game.id,
      categoryId: null,
      ownerName: 'Car Racing',
      sortOrder: 0,
      faqs: [],
    });
    const second = await createGroup({ scope: 'GAME', gameId: game.id, title: 'More' });
    expect(second.sortOrder).toBe(1);
    const categoryGroup = await createGroup({
      scope: 'CATEGORY',
      categoryId: category.id,
      title: 'About',
    });
    expect(categoryGroup.ownerName).toBe(category.name);

    const listed = await send('GET', `/v1/admin/faq-groups?gameId=${game.id}`);
    expect(GroupsBody.parse(listed.json()).data.map((group) => group.title)).toEqual([
      'About',
      'More',
    ]);
    const byScope = GroupsBody.parse(
      (await send('GET', '/v1/admin/faq-groups?scope=CATEGORY&pageSize=100')).json(),
    ).data;
    expect(byScope.every((group) => group.scope === 'CATEGORY')).toBe(true);
    expect(await database.client.auditLog.count({ where: { entityId: gameGroup.id } })).toBe(1);
  });
});

describe('questions', () => {
  it('keeps their order, sanitises answers and leaves hidden groups and questions out', async () => {
    const shown = `Shown ${unique()}`;
    const hidden = `Hidden ${unique()}`;
    const empty = `Empty ${unique()}`;
    const group = await createGroup({ scope: 'GLOBAL', title: shown });
    await createGroup({ scope: 'GLOBAL', title: hidden, isVisible: false }).then((other) =>
      addFaq(other.id, { question: 'Secret?' }),
    );
    await createGroup({ scope: 'GLOBAL', title: empty }).then((other) =>
      addFaq(other.id, { question: 'Draft?', isVisible: false }),
    );
    await addFaq(group.id, { question: 'First?' });
    await addFaq(group.id, { question: 'Second?', isVisible: false });
    const full = await addFaq(group.id, { question: 'Third?' });
    expect(full.faqs.map((faq) => [faq.question, faq.sortOrder])).toEqual([
      ['First?', 0],
      ['Second?', 1],
      ['Third?', 2],
    ]);
    expect(testApp.cacheRefreshes.at(-1)).toEqual(['faqs']);

    expect(await publicGlobalFaqs([shown, hidden, empty])).toEqual([
      {
        title: shown,
        faqs: [
          { question: 'First?', answerHtml: '<p>Answer to First?</p>' },
          { question: 'Third?', answerHtml: '<p>Answer to Third?</p>' },
        ],
      },
    ]);

    const [first, second, third] = full.faqs;
    if (first === undefined || second === undefined || third === undefined) {
      throw new Error('Three questions were added.');
    }
    const reordered = await send('PUT', `/v1/admin/faq-groups/${group.id}/faqs/order`, {
      faqIds: [third.id, first.id, second.id],
    });
    expect(reordered.statusCode, reordered.body).toBe(200);
    const afterReorder = GroupBody.parse(reordered.json()).data.faqs;
    expect(afterReorder.map((faq) => faq.question)).toEqual(['Third?', 'First?', 'Second?']);
    const shownAgain = await send('PATCH', `/v1/admin/faqs/${second.id}`, {
      isVisible: true,
      updatedAt: afterReorder.find((faq) => faq.id === second.id)?.updatedAt,
    });
    expect(shownAgain.statusCode, shownAgain.body).toBe(200);
    expect((await publicGlobalFaqs([shown]))[0]?.faqs.map((faq) => faq.question)).toEqual([
      'Third?',
      'First?',
      'Second?',
    ]);

    const incomplete = await send('PUT', `/v1/admin/faq-groups/${group.id}/faqs/order`, {
      faqIds: [third.id, first.id],
    });
    expect(incomplete.statusCode).toBe(400);
    const stale = await send('PATCH', `/v1/admin/faqs/${second.id}`, {
      question: 'Again?',
      updatedAt: second.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCodeOf(stale)).toBe('STALE_UPDATE');

    const removed = await send('DELETE', `/v1/admin/faqs/${first.id}`);
    expect(removed.statusCode).toBe(204);
    expect((await publicGlobalFaqs([shown]))[0]?.faqs.map((faq) => faq.question)).toEqual([
      'Third?',
      'Second?',
    ]);
    expect(
      await database.client.auditLog.findMany({
        where: { entityId: { in: [first.id, group.id] } },
        select: { action: true },
        orderBy: { createdAt: 'asc' },
      }),
    ).toEqual(
      expect.arrayContaining([
        { action: 'faq_groups.created' },
        { action: 'faqs.created' },
        { action: 'faqs.reordered' },
        { action: 'faqs.deleted' },
      ]),
    );
  });

  it('stores only safe answers and refuses one that is empty once cleaned', async () => {
    const group = await createGroup({ scope: 'DEVELOPER', title: `Dev ${unique()}` });
    for (const { name, html, mustKeep } of HOSTILE_RICH_TEXT) {
      const response = await send('POST', `/v1/admin/faq-groups/${group.id}/faqs`, {
        question: name,
        answerHtml: html,
      });
      if (response.statusCode === 400) {
        // Nothing was left once the unsafe parts were removed.
        expect(mustKeep, name).toBeUndefined();
        continue;
      }
      expect(response.statusCode, response.body).toBe(201);
      const saved = GroupBody.parse(response.json()).data.faqs.find((faq) => faq.question === name);
      expect(findUnsafeRichText(saved?.answerHtml ?? ''), name).toEqual([]);
      if (mustKeep !== undefined) {
        expect(saved?.answerHtml, name).toContain(mustKeep);
      }
    }
    const empty = await send('POST', `/v1/admin/faq-groups/${group.id}/faqs`, {
      question: 'Empty?',
      answerHtml: '<script>alert(1)</script>',
    });
    expect(empty.statusCode).toBe(400);

    const developer = await testApp.app.inject({ method: 'GET', url: '/v1/faqs?scope=DEVELOPER' });
    expect(
      PublicFaqsBody.parse(developer.json()).data.some((shown) => shown.title === group.title),
    ).toBe(true);
    expect(
      (await testApp.app.inject({ method: 'GET', url: '/v1/faqs?scope=GAME' })).statusCode,
    ).toBe(400);
  });

  it('edits and deletes a group with its questions, checking the loaded version', async () => {
    const group = await createGroup({ scope: 'GLOBAL', title: `Old ${unique()}` });
    await addFaq(group.id, { question: 'Kept?' });
    const stale = await send('PATCH', `/v1/admin/faq-groups/${group.id}`, {
      title: 'New',
      updatedAt: group.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    const current = GroupsBody.parse(
      (await send('GET', `/v1/admin/faq-groups?scope=GLOBAL&pageSize=100`)).json(),
    ).data.find((row) => row.id === group.id);
    const renamed = await send('PATCH', `/v1/admin/faq-groups/${group.id}`, {
      title: `New ${unique()}`,
      isVisible: false,
      updatedAt: current?.updatedAt,
    });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(GroupBody.parse(renamed.json()).data.isVisible).toBe(false);

    expect((await send('DELETE', `/v1/admin/faq-groups/${group.id}`)).statusCode).toBe(204);
    expect(await database.client.faq.count({ where: { groupId: group.id } })).toBe(0);
    expect((await send('DELETE', `/v1/admin/faq-groups/${group.id}`)).statusCode).toBe(404);
  });
});

describe('game and category FAQs', () => {
  it('shows a public game’s FAQs on its page and refreshes that game’s page only', async () => {
    const category = await createCategory();
    const game = await createPublicGame(category.id);
    testApp.cacheRefreshes.length = 0;
    const group = await createGroup({ scope: 'GAME', gameId: game.id, title: 'How to play' });
    await addFaq(group.id, { question: 'Controls?' });
    expect(testApp.cacheRefreshes).toEqual([[`game:${game.slug}`], [`game:${game.slug}`]]);

    const page = await testApp.app.inject({ method: 'GET', url: `/v1/games/${game.slug}` });
    expect(page.statusCode, page.body).toBe(200);
    expect(GameBody.parse(page.json()).data.faqs).toEqual([
      {
        title: 'How to play',
        faqs: [{ question: 'Controls?', answerHtml: '<p>Answer to Controls?</p>' }],
      },
    ]);

    const draft = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId: category.id,
    });
    testApp.cacheRefreshes.length = 0;
    await createGroup({ scope: 'GAME', gameId: draft.id, title: 'Draft help' });
    expect(testApp.cacheRefreshes.flat()).toEqual([]);
  });

  it('shows a visible category’s FAQs on its page and refreshes that page only', async () => {
    const category = await createCategory();
    const group = await createGroup({
      scope: 'CATEGORY',
      categoryId: category.id,
      title: 'About these games',
    });
    expect(testApp.cacheRefreshes).toEqual([[`category:${category.slug}`]]);
    await addFaq(group.id, { question: 'Free?' });
    const page = await testApp.app.inject({
      method: 'GET',
      url: `/v1/categories/${category.slug}`,
    });
    expect(page.statusCode, page.body).toBe(200);
    expect(CategoryBody.parse(page.json()).data.faqs).toEqual([
      {
        title: 'About these games',
        faqs: [{ question: 'Free?', answerHtml: '<p>Answer to Free?</p>' }],
      },
    ]);

    const hidden = await createCategory({ isVisible: false });
    testApp.cacheRefreshes.length = 0;
    await createGroup({ scope: 'CATEGORY', categoryId: hidden.id, title: 'Hidden' });
    expect(testApp.cacheRefreshes.flat()).toEqual([]);
  });

  it('moves the groups on a category merge and deletes them on a category delete', async () => {
    const source = await createCategory();
    const target = await createCategory();
    const doomed = await createCategory();
    const kept = await createGroup({ scope: 'CATEGORY', categoryId: target.id, title: 'Target' });
    const moved = await createGroup({ scope: 'CATEGORY', categoryId: source.id, title: 'Source' });
    await addFaq(moved.id, { question: 'Moved?' });
    const lost = await createGroup({ scope: 'CATEGORY', categoryId: doomed.id, title: 'Doomed' });
    await addFaq(lost.id, { question: 'Lost?' });

    const merge = await send('POST', `/v1/admin/categories/${source.id}/merge`, {
      targetCategoryId: target.id,
    });
    expect(merge.statusCode, merge.body).toBe(200);
    const targetGroups = GroupsBody.parse(
      (await send('GET', `/v1/admin/faq-groups?categoryId=${target.id}`)).json(),
    ).data;
    expect(targetGroups.map((group) => [group.id, group.sortOrder])).toEqual([
      [kept.id, 0],
      [moved.id, 1],
    ]);

    expect((await send('DELETE', `/v1/admin/categories/${doomed.id}`)).statusCode).toBe(204);
    expect(await database.client.faqGroup.count({ where: { id: lost.id } })).toBe(0);
    expect(await database.client.faq.count({ where: { groupId: lost.id } })).toBe(0);
  });
});

describe('permissions', () => {
  async function adminWith(permissions: readonly PermissionKey[]) {
    return loginAsAdmin(database.client, { permissions });
  }

  it('lets a game editor change game groups only, and a category manager category groups only', async () => {
    const category = await createCategory();
    const game = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId: category.id,
    });
    const gameEditor = await adminWith(['games.edit']);
    const categoryManager = await adminWith(['categories.manage']);
    const nobody = await adminWith(['pages.manage']);

    const gameGroup = await createGroup(
      { scope: 'GAME', gameId: game.id, title: 'Game help' },
      gameEditor,
    );
    await addFaq(gameGroup.id, { question: 'Mine?' }, gameEditor);
    const categoryGroup = await createGroup(
      { scope: 'CATEGORY', categoryId: category.id, title: 'Category help' },
      categoryManager,
    );

    const refusals = [
      send('POST', '/v1/admin/faq-groups', { scope: 'GLOBAL', title: 'No' }, gameEditor),
      send(
        'POST',
        '/v1/admin/faq-groups',
        { scope: 'CATEGORY', categoryId: category.id, title: 'No' },
        gameEditor,
      ),
      send(
        'POST',
        `/v1/admin/faq-groups/${gameGroup.id}/faqs`,
        { question: 'No?', answerHtml: '<p>No</p>' },
        categoryManager,
      ),
      send('DELETE', `/v1/admin/faq-groups/${categoryGroup.id}`, undefined, gameEditor),
      send('GET', '/v1/admin/faq-groups', undefined, gameEditor),
      send('GET', `/v1/admin/faq-groups?categoryId=${category.id}`, undefined, gameEditor),
      send('GET', `/v1/admin/faq-groups?gameId=${game.id}&scope=GLOBAL`, undefined, gameEditor),
      send('GET', `/v1/admin/faq-groups?gameId=${game.id}`, undefined, nobody),
      send('POST', '/v1/admin/faq-groups', { scope: 'GLOBAL', title: 'No' }, nobody),
    ];
    for (const response of await Promise.all(refusals)) {
      expect(response.statusCode, response.body).toBe(403);
    }

    const ownList = await send(
      'GET',
      `/v1/admin/faq-groups?gameId=${game.id}`,
      undefined,
      gameEditor,
    );
    expect(ownList.statusCode, ownList.body).toBe(200);
    expect(GroupsBody.parse(ownList.json()).data.map((group) => group.id)).toEqual([gameGroup.id]);

    const faqManager = await adminWith(['faqs.manage']);
    expect((await send('GET', '/v1/admin/faq-groups', undefined, faqManager)).statusCode).toBe(200);
    await createGroup({ scope: 'GLOBAL', title: `Managed ${unique()}` }, faqManager);
    expect(
      (await send('DELETE', `/v1/admin/faq-groups/${gameGroup.id}`, undefined, faqManager))
        .statusCode,
    ).toBe(204);
    // Answers may hold images from the media library.
    expect(
      (await send('GET', '/v1/admin/media?pageSize=1', undefined, faqManager)).statusCode,
    ).toBe(200);
  });
});
