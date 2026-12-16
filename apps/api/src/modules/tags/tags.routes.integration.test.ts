/**
 * P2-BE-04: the tag routes against a real database. Every test makes its own tags with unique names, so
 * the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminTagSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SUPER_ADMIN_ROLE_KEY,
  type AdminTag,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const TagBody = dataOf(AdminTagSchema);
const TagList = listOf(AdminTagSchema);

function unique(): string {
  return randomBytes(4).toString('hex');
}

function send(
  testApp: TestApp,
  actor: SignedInAdmin,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: actor.cookies,
    ...(method === 'GET' ? {} : { headers: actor.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

function errorCode(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function setUp(): Promise<{ testApp: TestApp; actor: SignedInAdmin }> {
  const testApp = await buildTestApp({ database: database.client, redis });
  const actor = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  return { testApp, actor };
}

async function createTag(
  testApp: TestApp,
  actor: SignedInAdmin,
  fields: { name?: string; slug?: string } = {},
): Promise<AdminTag> {
  const response = await send(testApp, actor, 'POST', '/v1/admin/tags', {
    name: fields.name ?? `Tag ${unique()}`,
    ...(fields.slug === undefined ? {} : { slug: fields.slug }),
  });
  expect(response.statusCode, response.body).toBe(201);
  return TagBody.parse(response.json()).data;
}

async function createGame(tagIds: readonly string[], { published = false } = {}) {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Test game',
      integrationMethod: 'EXTERNAL_URL',
      externalUrl: 'https://example.com/game',
      ...(published ? { status: 'PUBLISHED', publishedAt: new Date() } : {}),
      tags: { create: tagIds.map((tagId) => ({ tagId })) },
    },
  });
}

async function tagIdsOf(gameId: string): Promise<string[]> {
  const links = await database.client.gameTag.findMany({ where: { gameId } });
  return links.map((link) => link.tagId).sort();
}

describe('create, list and change', () => {
  it('creates a tag with a slug from its name and audits it', async () => {
    const { testApp, actor } = await setUp();
    const name = `Cars ${unique()}`;
    const tag = await createTag(testApp, actor, { name });
    expect(tag).toMatchObject({
      name,
      slug: name.toLowerCase().replace(' ', '-'),
      description: '',
      isVisible: true,
      gamesCount: 0,
    });
    expect(
      await database.client.auditLog.count({ where: { action: 'tags.created', entityId: tag.id } }),
    ).toBe(1);
    await testApp.close();
  });

  it('searches by part of the name or slug, and sorts', async () => {
    const { testApp, actor } = await setUp();
    const word = unique();
    const b = await createTag(testApp, actor, { name: `B ${word}` });
    const a = await createTag(testApp, actor, { name: `A ${word}` });
    await createTag(testApp, actor);

    const byName = TagList.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/tags?q=${word}`)).json(),
    );
    expect(byName.data.map((tag) => tag.id)).toEqual([a.id, b.id]);
    expect(byName.meta.total).toBe(2);

    const descending = TagList.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/tags?q=${word}&sort=-name`)).json(),
    );
    expect(descending.data.map((tag) => tag.id)).toEqual([b.id, a.id]);

    const unknownSort = await send(testApp, actor, 'GET', '/v1/admin/tags?sort=slug');
    expect(unknownSort.statusCode).toBe(400);
    await testApp.close();
  });

  it('refuses a slug another tag uses with 409 SLUG_TAKEN, on create and on change', async () => {
    const { testApp, actor } = await setUp();
    const slug = `same-${unique()}`;
    await createTag(testApp, actor, { slug });
    const again = await send(testApp, actor, 'POST', '/v1/admin/tags', { name: 'Other', slug });
    expect(again.statusCode).toBe(409);
    expect(errorCode(again)).toBe('SLUG_TAKEN');

    const other = await createTag(testApp, actor);
    const change = await send(testApp, actor, 'PATCH', `/v1/admin/tags/${other.id}`, {
      slug,
      updatedAt: other.updatedAt,
    });
    expect(change.statusCode).toBe(409);
    expect(errorCode(change)).toBe('SLUG_TAKEN');
    await testApp.close();
  });

  it('reads one tag by its id, and 404 for one that does not exist (P4-AD-06)', async () => {
    const { testApp, actor } = await setUp();
    const tag = await createTag(testApp, actor);
    const read = await send(testApp, actor, 'GET', `/v1/admin/tags/${tag.id}`);
    expect(read.statusCode, read.body).toBe(200);
    expect(TagBody.parse(read.json()).data).toEqual(tag);
    const missing = await send(
      testApp,
      actor,
      'GET',
      '/v1/admin/tags/01900000-0000-7000-8000-000000000000',
    );
    expect(missing.statusCode).toBe(404);
    await testApp.close();
  });

  it('changes a tag, audits before and after, and refuses a stale form', async () => {
    const { testApp, actor } = await setUp();
    const tag = await createTag(testApp, actor);
    const changed = await send(testApp, actor, 'PATCH', `/v1/admin/tags/${tag.id}`, {
      description: 'Fast cars.',
      isIndexable: false,
      updatedAt: tag.updatedAt,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(TagBody.parse(changed.json()).data).toMatchObject({
      description: 'Fast cars.',
      isIndexable: false,
    });

    const stale = await send(testApp, actor, 'PATCH', `/v1/admin/tags/${tag.id}`, {
      name: 'Too late',
      updatedAt: tag.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');

    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'tags.updated', entityId: tag.id },
    });
    expect(entry.details).toMatchObject({
      before: { isIndexable: true },
      after: { isIndexable: false, description: 'Fast cars.' },
    });
    await testApp.close();
  });
});

describe('merge', () => {
  it('keeps each game tagged once with the target, recounts it and removes the source', async () => {
    const { testApp, actor } = await setUp();
    const source = await createTag(testApp, actor);
    const target = await createTag(testApp, actor);
    const onlySource = await createGame([source.id], { published: true });
    const both = await createGame([source.id, target.id], { published: true });
    const draft = await createGame([source.id]);

    const response = await send(testApp, actor, 'POST', `/v1/admin/tags/${source.id}/merge`, {
      targetTagId: target.id,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(TagBody.parse(response.json()).data).toMatchObject({ id: target.id, gamesCount: 2 });

    expect(await tagIdsOf(onlySource.id)).toEqual([target.id]);
    expect(await tagIdsOf(both.id)).toEqual([target.id]);
    expect(await tagIdsOf(draft.id)).toEqual([target.id]);

    const list = TagList.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/tags?q=${source.slug}`)).json(),
    );
    expect(list.data).toEqual([]);
    expect(
      await database.client.auditLog.count({
        where: { action: 'tags.merged', entityId: source.id },
      }),
    ).toBe(1);
    await testApp.close();
  });

  it('refuses a merge into itself, or into a tag that does not exist', async () => {
    const { testApp, actor } = await setUp();
    const tag = await createTag(testApp, actor);
    const self = await send(testApp, actor, 'POST', `/v1/admin/tags/${tag.id}/merge`, {
      targetTagId: tag.id,
    });
    expect(self.statusCode).toBe(400);
    const missing = await send(testApp, actor, 'POST', `/v1/admin/tags/${tag.id}/merge`, {
      targetTagId: '0190a5e4-0000-7000-8000-000000000000',
    });
    expect(missing.statusCode).toBe(400);
    await testApp.close();
  });
});

describe('delete', () => {
  it('takes the tag off every game, frees its slug and audits it', async () => {
    const { testApp, actor } = await setUp();
    const slug = `gone-${unique()}`;
    const tag = await createTag(testApp, actor, { slug });
    const keep = await createTag(testApp, actor);
    const game = await createGame([tag.id, keep.id]);

    const response = await send(testApp, actor, 'DELETE', `/v1/admin/tags/${tag.id}`);
    expect(response.statusCode).toBe(204);
    expect(await tagIdsOf(game.id)).toEqual([keep.id]);
    await createTag(testApp, actor, { slug });
    expect(
      await database.client.auditLog.count({ where: { action: 'tags.deleted', entityId: tag.id } }),
    ).toBe(1);

    const again = await send(testApp, actor, 'DELETE', `/v1/admin/tags/${tag.id}`);
    expect(again.statusCode).toBe(404);
    await testApp.close();
  });
});

describe('permissions', () => {
  it('refuses every route to an admin without tags.manage', async () => {
    const { testApp, actor } = await setUp();
    const tag = await createTag(testApp, actor);
    const viewer = await loginAsAdmin(database.client, { permissions: ['categories.manage'] });

    const attempts = [
      send(testApp, viewer, 'GET', '/v1/admin/tags'),
      send(testApp, viewer, 'GET', `/v1/admin/tags/${tag.id}`),
      send(testApp, viewer, 'POST', '/v1/admin/tags', { name: 'Nope' }),
      send(testApp, viewer, 'PATCH', `/v1/admin/tags/${tag.id}`, {
        name: 'Nope',
        updatedAt: tag.updatedAt,
      }),
      send(testApp, viewer, 'POST', `/v1/admin/tags/${tag.id}/merge`, { targetTagId: tag.id }),
      send(testApp, viewer, 'DELETE', `/v1/admin/tags/${tag.id}`),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.statusCode).toBe(403);
    }
    await testApp.close();
  });

  it('lets an admin with games.edit list and search the tags, and nothing more', async () => {
    const { testApp, actor } = await setUp();
    const tag = await createTag(testApp, actor);
    const editor = await loginAsAdmin(database.client, {
      permissions: ['games.view', 'games.edit'],
    });

    const listed = await send(testApp, editor, 'GET', `/v1/admin/tags?q=${tag.slug}`);
    expect(listed.statusCode).toBe(200);
    expect(TagList.parse(listed.json()).data.map((item) => item.id)).toEqual([tag.id]);
    const other = await createTag(testApp, actor);

    const attempts = [
      send(testApp, editor, 'POST', '/v1/admin/tags', { name: 'Nope' }),
      send(testApp, editor, 'PATCH', `/v1/admin/tags/${tag.id}`, {
        name: 'Nope',
        updatedAt: tag.updatedAt,
      }),
      send(testApp, editor, 'POST', `/v1/admin/tags/${tag.id}/merge`, { targetTagId: other.id }),
      send(testApp, editor, 'DELETE', `/v1/admin/tags/${tag.id}`),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.statusCode).toBe(403);
    }
    // games.view alone does not list them.
    const viewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    expect((await send(testApp, viewer, 'GET', '/v1/admin/tags')).statusCode).toBe(403);
    await testApp.close();
  });
});
