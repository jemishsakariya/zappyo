/**
 * P3-BE-06: homepage sections against a real database — the admin rules (settings per type, order, hand-picked
 * games, stale edits, audit, permissions) and `GET /v1/homepage`, which keeps the admins' order and
 * visibility, skips a section with nothing to show, and builds the page in a fixed number of queries.
 */
import { randomBytes } from 'node:crypto';

import { createQueryCountingClient, type QueryCountingClient } from '@zappyo/database/testing';
import {
  AdminHomepageSectionListSchema,
  AdminHomepageSectionSchema,
  dataOf,
  defaultRuntimeConfigOf,
  ErrorBodySchema,
  HomepageSectionTypeListSchema,
  HOMEPAGE_SECTION_TYPES,
  PLAYER_DEFAULTS,
  PublicHomepageSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminHomepageSection,
  type PublicHomepageSection,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';
import { UNUSED_FAQS, UNUSED_SEO } from '#test/helpers/unused-seo.js';

import { NO_CACHE } from '../../common/cache/cache.js';
import { systemClock } from '../../common/time/clock.js';
import { createPublicCategoriesRepository } from '../categories/categories.public-repository.js';
import { createPublicCategoriesService } from '../categories/categories.public-service.js';
import { createPublicGamesRepository } from '../games/games.public-repository.js';
import { createPublicGamesService } from '../games/games.public-service.js';
import { createPublicHomepageService } from './homepage.public-service.js';
import { createHomepageRepository } from './homepage.repository.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const SectionBody = dataOf(AdminHomepageSectionSchema);
const UNKNOWN_ID = '01a279cd-0000-7000-8000-0000000000ff';

let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  categoryId = (
    await database.client.category.create({
      data: { slug: 'arcade', name: 'Arcade', isFeatured: true, colorHue: 20 },
    })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

/** Every test starts from an empty homepage. */
beforeEach(async () => {
  await database.client.homepageSection.deleteMany();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

function send(method: Method, url: string, payload?: object, as: SignedInAdmin = admin) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

async function addSection(
  type: (typeof HOMEPAGE_SECTION_TYPES)[number],
  body: { title?: string; settings?: object; isVisible?: boolean } = {},
): Promise<AdminHomepageSection> {
  const response = ok(
    await send('POST', '/v1/admin/homepage/sections', {
      title: body.title ?? `${type} ${unique()}`,
      type,
      ...(body.settings === undefined ? {} : { settings: body.settings }),
      ...(body.isVisible === undefined ? {} : { isVisible: body.isVisible }),
    }),
    201,
  );
  return SectionBody.parse(response.json()).data;
}

async function makeGame(title: string, { publish = true, category = categoryId } = {}) {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId: category,
    title,
  });
  if (publish) {
    ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
  }
  return game;
}

async function homepage(): Promise<PublicHomepageSection[]> {
  const response = await testApp.app.inject({ method: 'GET', url: '/v1/homepage' });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toBe('public, max-age=60');
  return PublicHomepageSchema.parse(response.json()).data;
}

function sectionOf<Type extends PublicHomepageSection['type']>(
  sections: PublicHomepageSection[],
  type: Type,
): Extract<PublicHomepageSection, { type: Type }> | undefined {
  return sections.find(
    (section): section is Extract<PublicHomepageSection, { type: Type }> => section.type === type,
  );
}

describe('admin homepage sections', () => {
  it('lists every section type with its default settings', async () => {
    const types = HomepageSectionTypeListSchema.parse(
      ok(await send('GET', '/v1/admin/homepage/section-types')).json(),
    ).data;
    expect(types.map((info) => info.type)).toEqual([...HOMEPAGE_SECTION_TYPES]);
    expect(types.find((info) => info.type === 'NEW')).toMatchObject({
      hasGames: true,
      allowsManualGames: true,
      isPerVisitor: false,
      defaultSettings: { source: 'AUTOMATIC', limit: 10 },
    });
    expect(types.find((info) => info.type === 'CATEGORY')?.defaultSettings).toBeNull();
    expect(types.find((info) => info.type === 'RECENTLY_PLAYED')?.isPerVisitor).toBe(true);
  });

  it('adds sections at the end with their defaults, a key from the title and an audit entry', async () => {
    const first = await addSection('NEW', { title: 'New this week' });
    const second = await addSection('NEW', { title: 'New this week' });

    expect(first).toMatchObject({
      key: 'new-this-week',
      settings: { source: 'AUTOMATIC', limit: 10 },
      isVisible: true,
      games: [],
    });
    expect(second.key).toBe('new-this-week-2');
    expect(second.sortOrder).toBeGreaterThan(first.sortOrder);
    expect(
      await database.client.auditLog.count({
        where: { action: 'homepage.section_created', entityId: first.id },
      }),
    ).toBe(1);
  });

  it('refuses settings that do not fit the type, and a missing category or collection', async () => {
    const wrong = await send('POST', '/v1/admin/homepage/sections', {
      title: 'Bad',
      type: 'NEW',
      settings: { limit: 500 },
    });
    expect(wrong.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(wrong.json()).error.details).toEqual([
      expect.objectContaining({ path: 'settings.limit' }),
    ]);
    for (const [type, settings] of [
      ['CATEGORY', { categoryId: UNKNOWN_ID }],
      ['COLLECTION', { collectionId: UNKNOWN_ID }],
      ['CATEGORY', {}],
    ] as const) {
      const refused = await send('POST', '/v1/admin/homepage/sections', {
        title: 'Missing',
        type,
        settings,
      });
      expect(refused.statusCode, type).toBe(400);
    }
  });

  it('edits title, visibility and settings with the stale check; a new type starts from its defaults', async () => {
    const section = await addSection('NEW', { settings: { limit: 4 } });

    const renamed = SectionBody.parse(
      ok(
        await send('PATCH', `/v1/admin/homepage/sections/${section.id}`, {
          title: 'Fresh games',
          isVisible: false,
          updatedAt: section.updatedAt,
        }),
      ).json(),
    ).data;
    expect(renamed).toMatchObject({
      title: 'Fresh games',
      isVisible: false,
      settings: { limit: 4 },
    });

    const stale = await send('PATCH', `/v1/admin/homepage/sections/${section.id}`, {
      title: 'Again',
      updatedAt: section.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(stale.json()).error.code).toBe('STALE_UPDATE');

    const retyped = SectionBody.parse(
      ok(
        await send('PATCH', `/v1/admin/homepage/sections/${section.id}`, {
          type: 'MOST_PLAYED',
          updatedAt: renamed.updatedAt,
        }),
      ).json(),
    ).data;
    expect(retyped).toMatchObject({ type: 'MOST_PLAYED', settings: { limit: 9 } });
    expect(
      await database.client.auditLog.count({
        where: { action: 'homepage.section_updated', entityId: section.id },
      }),
    ).toBe(2);
  });

  it('sanitises an intro text', async () => {
    const intro = await addSection('SEO_TEXT', {
      settings: { bodyHtml: '<p>Play <script>alert(1)</script>free</p>' },
    });
    expect(intro.settings.bodyHtml).toBe('<p>Play free</p>');
  });

  it('saves the order only when every section is listed once', async () => {
    const [one, two, three] = [
      await addSection('NEW'),
      await addSection('MANUAL'),
      await addSection('AD_SLOT'),
    ];

    const missing = await send('PUT', '/v1/admin/homepage/sections/order', {
      sectionIds: [three.id, one.id],
    });
    expect(missing.statusCode).toBe(400);

    const saved = AdminHomepageSectionListSchema.parse(
      ok(
        await send('PUT', '/v1/admin/homepage/sections/order', {
          sectionIds: [three.id, one.id, two.id],
        }),
      ).json(),
    ).data;
    expect(saved.map((section) => section.id)).toEqual([three.id, one.id, two.id]);
    const listed = AdminHomepageSectionListSchema.parse(
      ok(await send('GET', '/v1/admin/homepage/sections')).json(),
    ).data;
    expect(listed.map((section) => section.id)).toEqual([three.id, one.id, two.id]);
    expect(
      await database.client.auditLog.count({ where: { action: 'homepage.sections_reordered' } }),
    ).toBeGreaterThan(0);
  });

  it('keeps a hand-picked list in order, refuses it where a type has none, and deletes a section', async () => {
    const manual = await addSection('MANUAL');
    const [alpha, beta] = [await makeGame('Alpha'), await makeGame('Beta')];

    const saved = SectionBody.parse(
      ok(
        await send('PUT', `/v1/admin/homepage/sections/${manual.id}/games`, {
          gameIds: [beta.id, alpha.id],
          updatedAt: manual.updatedAt,
        }),
      ).json(),
    ).data;
    expect(saved.games.map((game) => game.id)).toEqual([beta.id, alpha.id]);

    const unknownGame = await send('PUT', `/v1/admin/homepage/sections/${manual.id}/games`, {
      gameIds: [UNKNOWN_ID],
      updatedAt: saved.updatedAt,
    });
    expect(unknownGame.statusCode).toBe(400);

    const categories = await addSection('CATEGORIES');
    const noList = await send('PUT', `/v1/admin/homepage/sections/${categories.id}/games`, {
      gameIds: [alpha.id],
      updatedAt: categories.updatedAt,
    });
    expect(noList.statusCode).toBe(400);

    ok(await send('DELETE', `/v1/admin/homepage/sections/${manual.id}`), 204);
    expect((await send('DELETE', `/v1/admin/homepage/sections/${manual.id}`)).statusCode).toBe(404);
    expect(
      await database.client.auditLog.count({
        where: { action: 'homepage.section_deleted', entityId: manual.id },
      }),
    ).toBe(1);
  });

  it('needs homepage.manage, and a session', async () => {
    const section = await addSection('NEW');
    const editor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const attempts = await Promise.all([
      send('GET', '/v1/admin/homepage/section-types', undefined, editor),
      send('GET', '/v1/admin/homepage/sections', undefined, editor),
      send('POST', '/v1/admin/homepage/sections', { title: 'x', type: 'NEW' }, editor),
      send(
        'PATCH',
        `/v1/admin/homepage/sections/${section.id}`,
        { title: 'x', updatedAt: section.updatedAt },
        editor,
      ),
      send('PUT', '/v1/admin/homepage/sections/order', { sectionIds: [section.id] }, editor),
      send(
        'PUT',
        `/v1/admin/homepage/sections/${section.id}/games`,
        { gameIds: [], updatedAt: section.updatedAt },
        editor,
      ),
      send('DELETE', `/v1/admin/homepage/sections/${section.id}`, undefined, editor),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([
      403, 403, 403, 403, 403, 403, 403,
    ]);
    const anonymous = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/homepage/sections',
    });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('GET /v1/homepage', () => {
  it('keeps the order and leaves out hidden sections and sections with nothing to show', async () => {
    await makeGame('Shown');
    const intro = await addSection('SEO_TEXT', { settings: { bodyHtml: '<p>Hello</p>' } });
    const hidden = await addSection('NEW', { isVisible: false });
    const latest = await addSection('NEW', { title: 'New this week' });
    const emptyManual = await addSection('MANUAL');
    const history = await addSection('RECENTLY_PLAYED', { settings: { limit: 6 } });
    ok(
      await send('PUT', '/v1/admin/homepage/sections/order', {
        sectionIds: [latest.id, history.id, emptyManual.id, hidden.id, intro.id],
      }),
    );

    const sections = await homepage();

    expect(sections.map((section) => section.key)).toEqual([latest.key, history.key, intro.key]);
    expect(sections[1]).toEqual({
      key: history.key,
      title: history.title,
      type: 'RECENTLY_PLAYED',
      limit: 6,
    });
    expect(sections[2]).toMatchObject({ type: 'SEO_TEXT', bodyHtml: '<p>Hello</p>' });
    expect(JSON.stringify(sections)).not.toContain(latest.id);
  });

  it('fills the featured section with featured games first, then trending ones', async () => {
    const plain = await makeGame('Plain');
    const star = await makeGame('Star');
    await database.client.game.update({ where: { id: star.id }, data: { isFeatured: true } });
    await addSection('FEATURED', { settings: { limit: 2, label: 'Pick of the week' } });

    const featured = sectionOf(await homepage(), 'FEATURED');

    expect(featured).toMatchObject({ label: 'Pick of the week', heroImageUrl: null });
    expect(featured?.games.map((game) => game.slug)).toEqual([star.slug, plain.slug]);
  });

  it('shows hand-picked games in order, without the ones players cannot see', async () => {
    const [first, second] = [await makeGame('First'), await makeGame('Second')];
    const draft = await makeGame('Draft', { publish: false });
    const section = await addSection('NEW', { settings: { source: 'MANUAL', limit: 5 } });
    ok(
      await send('PUT', `/v1/admin/homepage/sections/${section.id}/games`, {
        gameIds: [second.id, draft.id, first.id],
        updatedAt: section.updatedAt,
      }),
    );

    const newest = sectionOf(await homepage(), 'NEW');

    expect(newest?.games.map((game) => game.slug)).toEqual([second.slug, first.slug]);
  });

  it('resolves category, collection and category-card sections, and skips hidden or deleted targets', async () => {
    const hiddenCategory = await database.client.category.create({
      data: { slug: `hidden-${unique()}`, name: 'Hidden', isVisible: false },
    });
    const puzzle = await database.client.category.create({
      data: { slug: `puzzle-${unique()}`, name: 'Puzzle', colorHue: 200 },
    });
    const game = await makeGame('Puzzler', { category: puzzle.id });
    const collection = await database.client.collection.create({
      data: {
        slug: `picks-${unique()}`,
        title: 'Picks',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    const gone = await database.client.collection.create({
      data: {
        slug: `gone-${unique()}`,
        title: 'Gone',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    await database.client.collectionGame.createMany({
      data: [
        { collectionId: collection.id, gameId: game.id, sortOrder: 0 },
        { collectionId: gone.id, gameId: game.id, sortOrder: 0 },
      ],
    });
    await addSection('CATEGORY', { title: 'Puzzles', settings: { categoryId: puzzle.id } });
    await addSection('CATEGORY', { title: 'Hidden', settings: { categoryId: hiddenCategory.id } });
    await addSection('COLLECTION', {
      title: 'Our picks',
      settings: { collectionId: collection.id },
    });
    await addSection('COLLECTION', { title: 'Gone', settings: { collectionId: gone.id } });
    await addSection('CATEGORIES');
    await database.client.collection.update({
      where: { id: gone.id },
      data: { deletedAt: new Date() },
    });

    const sections = await homepage();

    expect(sections.map((section) => section.title)).toEqual([
      'Puzzles',
      'Our picks',
      expect.any(String),
    ]);
    expect(sectionOf(sections, 'CATEGORY')).toMatchObject({
      category: { slug: puzzle.slug, name: 'Puzzle', colorHue: 200 },
      games: [{ slug: game.slug }],
    });
    expect(sectionOf(sections, 'COLLECTION')).toMatchObject({
      collection: { slug: collection.slug, title: 'Picks' },
    });
    expect(sectionOf(sections, 'CATEGORIES')?.categories.map((item) => item.slug)).toEqual([
      'arcade',
    ]);
  });

  it('lists a category section in the Popular order: the popularity score first, then the manual order (P7-BE-06)', async () => {
    const racing = await database.client.category.create({
      data: { slug: `racing-${unique()}`, name: 'Racing' },
    });
    // Made in this order, so the manual order (newest first) is the reverse.
    const mostPopular = await makeGame('Most popular', { category: racing.id });
    const lessPopular = await makeGame('Less popular', { category: racing.id });
    const unscored = await makeGame('Unscored', { category: racing.id });
    await database.client.game.update({
      where: { id: mostPopular.id },
      data: { popularityScore: 50 },
    });
    await database.client.game.update({
      where: { id: lessPopular.id },
      data: { popularityScore: 10 },
    });
    await addSection('CATEGORY', { title: 'Racing', settings: { categoryId: racing.id } });

    expect(sectionOf(await homepage(), 'CATEGORY')?.games.map((game) => game.slug)).toEqual([
      mostPopular.slug,
      lessPopular.slug,
      unscored.slug,
    ]);
  });

  it('builds the page in the same number of queries however many sections and games it has', async () => {
    const counting: QueryCountingClient = createQueryCountingClient(database.url);
    try {
      const service = createPublicHomepageService({
        database: counting.client,
        repository: createHomepageRepository(),
        publicUrls: { media: (key) => `https://assets.example.com/${key}` },
        publicGames: createPublicGamesService({
          database: counting.client,
          publicUrls: { media: (key) => `https://assets.example.com/${key}` },
          clock: systemClock,
          repository: createPublicGamesRepository(),
          cache: NO_CACHE,
          readRatingMinimum: () => Promise.resolve(10),
          readRuntimeDefaults: () => Promise.resolve(defaultRuntimeConfigOf(PLAYER_DEFAULTS)),
          seo: UNUSED_SEO,
          faqs: UNUSED_FAQS,
        }),
        publicCategories: createPublicCategoriesService({
          database: counting.client,
          publicUrls: { media: (key) => `https://assets.example.com/${key}` },
          repository: createPublicCategoriesRepository(),
          cache: NO_CACHE,
          seo: UNUSED_SEO,
          faqs: UNUSED_FAQS,
        }),
        cache: NO_CACHE,
      });
      const collection = await database.client.collection.create({
        data: {
          slug: `set-${unique()}`,
          title: 'Set',
          status: 'PUBLISHED',
          publishedAt: new Date(),
        },
      });
      const addOneOfEach = async () => {
        await addSection('FEATURED');
        await addSection('TRENDING');
        await addSection('NEW');
        await addSection('MOST_PLAYED');
        await addSection('RECOMMENDED');
        await addSection('CATEGORY', { settings: { categoryId } });
        await addSection('COLLECTION', { settings: { collectionId: collection.id } });
        const manual = await addSection('MANUAL');
        await addSection('CATEGORIES');
        await addSection('SEO_TEXT', { settings: { bodyHtml: '<p>Hi</p>' } });
        return manual;
      };
      const addGames = async (count: number, manual: AdminHomepageSection) => {
        const games = [];
        for (let index = 0; index < count; index += 1) {
          games.push(await makeGame(`Game ${unique()}`));
        }
        await database.client.collectionGame.createMany({
          data: games.map((game, index) => ({
            collectionId: collection.id,
            gameId: game.id,
            sortOrder: 100 + index,
          })),
          skipDuplicates: true,
        });
        ok(
          await send('PUT', `/v1/admin/homepage/sections/${manual.id}/games`, {
            gameIds: games.map((game) => game.id),
            updatedAt: manual.updatedAt,
          }),
        );
      };

      await addGames(2, await addOneOfEach());
      counting.reset();
      const small = await service.getHomepage();
      const smallCount = counting.count();

      await addGames(6, await addOneOfEach());
      counting.reset();
      const large = await service.getHomepage();

      expect(large.length).toBeGreaterThan(small.length);
      expect(counting.count()).toBe(smallCount);
      // 18 statements today: Prisma sends nested selects (tiles, media, categories) as their own statements.
      expect(smallCount).toBeLessThanOrEqual(20);
    } finally {
      await counting.client.$disconnect();
    }
  });
});
