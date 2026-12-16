/**
 * P4-BE-02: SEO settings and per-page overrides against a real database — the `seo` settings group behind
 * `seo.manage`; overrides saved, merged and returned in the public `seo` blocks; drafts and hidden items
 * give nothing; who may save what; the stale check; the cache tags each save refreshes; the trusted link
 * hosts the sanitiser reads.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminSeoMetadataSchema,
  AdminSeoSettingsSchema,
  dataOf,
  ErrorBodySchema,
  PublicCategorySchema,
  PublicCollectionPageSchema,
  PublicGameSchema,
  PublicSeoSettingsSchema,
  PublicTagPageSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminSeoMetadata,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const MetadataBody = dataOf(AdminSeoMetadataSchema);
const SettingsBody = dataOf(AdminSeoSettingsSchema);

let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;
let categorySlug: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  const category = await database.client.category.create({
    data: { slug: `seo-${unique()}`, name: 'Racing' },
  });
  categoryId = category.id;
  categorySlug = category.slug;
});

afterAll(async () => {
  await testApp.close();
});

beforeEach(() => {
  testApp.cacheRefreshes.length = 0;
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object, as = admin) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function getPublic(url: string) {
  return testApp.app.inject({ method: 'GET', url });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

function errorCode(response: Awaited<ReturnType<typeof send>>): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

const EMPTY = {
  metaTitle: null,
  metaDescription: null,
  canonicalPath: null,
  ogTitle: null,
  ogDescription: null,
  ogImageMediaId: null,
  structuredData: { disabledTypes: [] },
};

async function readMetadata(path: string, as = admin): Promise<AdminSeoMetadata> {
  return MetadataBody.parse(
    ok(await send('GET', `/v1/admin/seo/metadata/${path}`, undefined, as)).json(),
  ).data;
}

async function saveMetadata(path: string, body: object, as = admin) {
  const current = await readMetadata(path);
  return send(
    'PUT',
    `/v1/admin/seo/metadata/${path}`,
    { ...EMPTY, updatedAt: current.updatedAt, ...body },
    as,
  );
}

async function publishedGame(title = 'Car Racing') {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
    title,
  });
  ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
  testApp.cacheRefreshes.length = 0;
  return database.client.game.findUniqueOrThrow({ where: { id: game.id } });
}

async function imageAsset() {
  const prefix = `media/2026/12/${unique()}/`;
  return database.client.mediaAsset.create({
    data: {
      kind: 'IMAGE',
      status: 'READY',
      storagePrefix: prefix,
      originalFileName: 'share.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '',
      width: 1200,
      height: 630,
      variants: [
        { format: 'webp', width: 1200, height: 630, sizeBytes: 100, key: `${prefix}w1200.webp` },
      ],
    },
  });
}

describe('SEO settings', () => {
  it('reads the defaults, saves with seo.manage only and refreshes the settings and seo tags', async () => {
    const editor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    expect(errorCode(await send('GET', '/v1/admin/seo/settings', undefined, editor))).toBe(
      'FORBIDDEN',
    );
    const seoManager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const current = SettingsBody.parse(
      ok(await send('GET', '/v1/admin/seo/settings', undefined, seoManager)).json(),
    ).data;
    expect(current.values).toMatchObject({ canonicalOrigin: null, trustedLinkHosts: [] });

    const saved = ok(
      await send(
        'PUT',
        '/v1/admin/seo/settings',
        {
          values: {
            ...current.values,
            googleSiteVerification: 'google-code-123',
            titleTemplates: { ...current.values.titleTemplates, list: '{title} — {siteName}' },
          },
          updatedAt: current.updatedAt,
        },
        seoManager,
      ),
    );
    expect(SettingsBody.parse(saved.json()).data.values).toMatchObject({
      googleSiteVerification: 'google-code-123',
    });
    expect(testApp.cacheRefreshes).toEqual([['settings', 'seo']]);
    const audit = await database.client.auditLog.count({
      where: { action: 'settings.updated', adminUserId: seoManager.adminUserId },
    });
    expect(audit).toBe(1);

    const publicSettings = dataOf(PublicSeoSettingsSchema).parse(
      ok(await getPublic('/v1/seo/settings')).json(),
    ).data;
    expect(publicSettings.googleSiteVerification).toBe('google-code-123');
    expect(publicSettings.staticRoutes['new-games']?.title).toBe('New Games — Zappyo');

    const savedAt = SettingsBody.parse(saved.json()).data.updatedAt;
    const invalid = await send(
      'PUT',
      '/v1/admin/seo/settings',
      { values: { ...current.values, categoryMinGamesToIndex: -1 }, updatedAt: savedAt },
      seoManager,
    );
    expect(invalid.statusCode).toBe(400);
  });

  it('takes the default social image by media id, keeps its key and never sends the key back', async () => {
    const image = await imageAsset();
    const current = SettingsBody.parse(ok(await send('GET', '/v1/admin/seo/settings')).json()).data;
    expect(current.site.siteName).toBe('Zappyo');

    const response = ok(
      await send('PUT', '/v1/admin/seo/settings', {
        values: { ...current.values, defaultSocialImageMediaId: image.id },
        updatedAt: current.updatedAt,
      }),
    );
    const saved = SettingsBody.parse(response.json()).data;
    expect(saved.values.defaultSocialImageMediaId).toBe(image.id);
    expect(saved.defaultSocialImage).toMatchObject({ id: image.id, width: 1200 });
    expect(response.json()).not.toHaveProperty('data.values.defaultSocialImageKey');

    const stored = await database.client.siteSetting.findUniqueOrThrow({
      where: { groupKey: 'seo' },
    });
    expect(stored.value).toMatchObject({
      defaultSocialImageKey: `${image.storagePrefix}w1200.webp`,
    });
    const publicSettings = dataOf(PublicSeoSettingsSchema).parse(
      ok(await getPublic('/v1/seo/settings')).json(),
    ).data;
    expect(publicSettings.defaultSocialImageUrl).toMatch(/w1200\.webp$/);

    const unprocessed = await database.client.mediaAsset.update({
      where: { id: (await imageAsset()).id },
      data: { status: 'PROCESSING', variants: [] },
    });
    const refused = await send('PUT', '/v1/admin/seo/settings', {
      values: { ...saved.values, defaultSocialImageMediaId: unprocessed.id },
      updatedAt: saved.updatedAt,
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.body).toContain('values.defaultSocialImageMediaId');

    ok(
      await send('PUT', '/v1/admin/seo/settings', {
        values: { ...saved.values, defaultSocialImageMediaId: null },
        updatedAt: saved.updatedAt,
      }),
    );
  });
});

describe('a page’s SEO fields', () => {
  it('saves a game’s overrides, index switch and social image, and the public page gets them', async () => {
    const game = await publishedGame();
    const before = PublicGameSchema.parse(
      dataOf(PublicGameSchema).parse(ok(await getPublic(`/v1/games/${game.slug}`)).json()).data,
    );
    expect(before.seo).toMatchObject({
      title: 'Car Racing | Zappyo',
      canonicalPath: `/games/${game.slug}`,
      isIndexable: true,
    });

    const image = await imageAsset();
    const saved = MetadataBody.parse(
      ok(
        await saveMetadata(`game/${game.id}`, {
          metaTitle: '  Race now  ',
          metaDescription: '',
          isIndexable: false,
          socialImageMediaId: image.id,
        }),
      ).json(),
    ).data;
    expect(saved).toMatchObject({
      label: 'Car Racing',
      path: `/games/${game.slug}`,
      metaTitle: 'Race now',
      metaDescription: null,
      isIndexable: false,
      socialImage: { id: image.id },
      preview: { title: 'Race now', isIndexable: false },
      // What the form shows for empty fields: the template with the game's own title.
      defaults: { title: 'Car Racing | Zappyo', canonicalPath: `/games/${game.slug}` },
    });
    expect(saved.preview.ogImageUrl).toContain(`${image.storagePrefix}w1200.webp`);
    // The page tag comes from the game change; the sitemap from the index switch.
    expect(testApp.cacheRefreshes.flat().sort()).toEqual(
      expect.arrayContaining([`game:${game.slug}`, 'seo']),
    );

    const after = PublicGameSchema.parse(
      dataOf(PublicGameSchema).parse(ok(await getPublic(`/v1/games/${game.slug}`)).json()).data,
    );
    expect(after.seo).toMatchObject({ title: 'Race now', isIndexable: false });
    expect(after.seo?.ogImageUrl).toContain(`${image.storagePrefix}w1200.webp`);
    expect(
      await database.client.auditLog.count({
        where: { action: 'seo.metadata_saved', entityId: game.id },
      }),
    ).toBe(1);
  });

  it('refuses a save from someone who loaded an older version', async () => {
    const game = await publishedGame('Stale Racing');
    ok(await saveMetadata(`game/${game.id}`, { metaTitle: 'First' }));
    const late = await send('PUT', `/v1/admin/seo/metadata/game/${game.id}`, {
      ...EMPTY,
      metaTitle: 'Second',
      updatedAt: null,
    });
    expect(late.statusCode).toBe(409);
    expect(errorCode(late)).toBe('STALE_UPDATE');
    const again = await readMetadata(`game/${game.id}`);
    expect(again.metaTitle).toBe('First');
  });

  it('refreshes a visible category’s page, and its list and the sitemap when the index changes', async () => {
    await publishedGame('Category Racer');
    const description = 'Fast racing games for everyone who loves speed and tight corners.';
    ok(await saveMetadata(`category/${categoryId}`, { metaDescription: description }));
    expect(testApp.cacheRefreshes).toEqual([[`category:${categorySlug}`]]);
    testApp.cacheRefreshes.length = 0;
    const before = await database.client.category.findUniqueOrThrow({ where: { id: categoryId } });
    ok(
      await saveMetadata(`category/${categoryId}`, {
        metaDescription: description,
        isIndexable: false,
      }),
    );
    expect(testApp.cacheRefreshes).toEqual([[`category:${categorySlug}`, 'categories', 'seo']]);
    // The switch is the SEO fields' own: the category's form, open beside them, is not made stale.
    const after = await database.client.category.findUniqueOrThrow({ where: { id: categoryId } });
    expect(after).toMatchObject({ isIndexable: false, updatedAt: before.updatedAt });

    const page = PublicCategorySchema.parse(
      dataOf(PublicCategorySchema).parse(
        ok(await getPublic(`/v1/categories/${categorySlug}`)).json(),
      ).data,
    );
    expect(page.seo).toMatchObject({
      title: 'Racing Games | Zappyo',
      description,
      isIndexable: false,
    });
    ok(await saveMetadata(`category/${categoryId}`, { isIndexable: true }));
  });

  it('marks a tag page with too few public games noindex', async () => {
    const tag = await database.client.tag.create({ data: { slug: `t-${unique()}`, name: 'Cars' } });
    const page = PublicTagPageSchema.parse(
      dataOf(PublicTagPageSchema).parse(ok(await getPublic(`/v1/tags/${tag.slug}`)).json()).data,
    );
    expect(page.seo).toMatchObject({
      title: 'Cars Games | Zappyo',
      description: 'Free cars games to play in your browser.',
      canonicalPath: `/tag/${tag.slug}`,
      isIndexable: false,
    });
  });

  it('gives no SEO data for a draft or hidden item, and a draft save refreshes no page', async () => {
    const draft = await database.client.collection.create({
      data: { slug: `draft-${unique()}`, title: 'Draft picks' },
    });
    ok(await saveMetadata(`collection/${draft.id}`, { metaTitle: 'Secret plans' }));
    expect(testApp.cacheRefreshes).toEqual([]);
    expect((await getPublic(`/v1/collections/${draft.slug}`)).statusCode).toBe(404);

    const hidden = await database.client.category.create({
      data: { slug: `hidden-${unique()}`, name: 'Hidden', isVisible: false },
    });
    ok(await saveMetadata(`category/${hidden.id}`, { metaTitle: 'Hidden title' }));
    expect(testApp.cacheRefreshes).toEqual([]);
    expect((await getPublic(`/v1/categories/${hidden.slug}`)).statusCode).toBe(404);

    const published = await database.client.collection.create({
      data: {
        slug: `live-${unique()}`,
        title: 'Live picks',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    ok(await saveMetadata(`collection/${published.id}`, { ogTitle: 'Share these' }));
    expect(testApp.cacheRefreshes).toEqual([[`collection:${published.slug}`]]);
    const page = PublicCollectionPageSchema.parse(
      ok(await getPublic(`/v1/collections/${published.slug}`)).json(),
    );
    expect(page.data.seo).toMatchObject({ title: 'Live picks | Zappyo', ogTitle: 'Share these' });
  });

  it('saves a fixed page’s values, which the public settings give', async () => {
    ok(await saveMetadata('static-route/home', { metaTitle: 'Free games online' }));
    expect(testApp.cacheRefreshes).toEqual([['seo']]);
    const publicSettings = dataOf(PublicSeoSettingsSchema).parse(
      ok(await getPublic('/v1/seo/settings')).json(),
    ).data;
    expect(publicSettings.staticRoutes.home).toMatchObject({
      title: 'Free games online',
      canonicalPath: '/',
      isIndexable: true,
    });
  });

  it('lets seo.manage or the item’s own permission in, and no one else', async () => {
    const game = await publishedGame('Guarded');
    const tags = await loginAsAdmin(database.client, { permissions: ['tags.manage'] });
    const games = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const seo = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const viewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });

    const reads = await Promise.all(
      [games, seo, tags, viewer].map(async (as) =>
        send('GET', `/v1/admin/seo/metadata/game/${game.id}`, undefined, as),
      ),
    );
    expect(reads.map((response) => response.statusCode)).toEqual([200, 200, 403, 403]);
    expect(
      (await saveMetadata(`game/${game.id}`, { metaTitle: 'By editor' }, games)).statusCode,
    ).toBe(200);
    expect(
      (await saveMetadata(`category/${categoryId}`, { metaTitle: 'Nope' }, games)).statusCode,
    ).toBe(403);
    expect(
      (await send('GET', '/v1/admin/seo/metadata/static-route/home', undefined, games)).statusCode,
    ).toBe(403);
    expect(
      (await send('GET', '/v1/admin/seo/metadata/static-route/home', undefined, seo)).statusCode,
    ).toBe(200);
  });

  it('refuses fields that do not fit the page, unknown pages and images outside the library', async () => {
    const static_ = await saveMetadata('static-route/faq', { isIndexable: false });
    expect(static_.statusCode).toBe(400);
    const notGame = await saveMetadata(`category/${categoryId}`, {
      socialImageMediaId: (await imageAsset()).id,
    });
    expect(notGame.statusCode).toBe(400);
    expect((await send('GET', '/v1/admin/seo/metadata/static-route/nowhere')).statusCode).toBe(404);
    expect((await send('GET', '/v1/admin/seo/metadata/game/not-a-uuid')).statusCode).toBe(404);
    expect(
      (await send('GET', '/v1/admin/seo/metadata/tag/018f0000-0000-7000-8000-000000000000'))
        .statusCode,
    ).toBe(404);
    const missingImage = await saveMetadata(`category/${categoryId}`, {
      ogImageMediaId: '018f0000-0000-7000-8000-000000000000',
    });
    expect(missingImage.statusCode).toBe(400);
    const fullUrl = await saveMetadata(`category/${categoryId}`, {
      canonicalPath: 'https://elsewhere.example/page',
    });
    expect(fullUrl.statusCode).toBe(400);
  });
});

describe('trusted link hosts', () => {
  it('drops nofollow from links to a trusted host in content saved after the settings change', async () => {
    const link = '<p><a href="https://partner.example/x">Partner</a></p>';
    const before = ok(
      await send('POST', '/v1/admin/categories', {
        name: `Before ${unique()}`,
        descriptionHtml: link,
      }),
      201,
    );
    expect(before.body).toContain('noopener nofollow');

    const current = SettingsBody.parse(ok(await send('GET', '/v1/admin/seo/settings')).json()).data;
    ok(
      await send('PUT', '/v1/admin/seo/settings', {
        values: { ...current.values, trustedLinkHosts: ['partner.example'] },
        updatedAt: current.updatedAt,
      }),
    );
    const after = ok(
      await send('POST', '/v1/admin/categories', {
        name: `After ${unique()}`,
        descriptionHtml: link,
      }),
      201,
    );
    expect(after.body).toContain('rel=\\"noopener\\"');
    expect(after.body).not.toContain('nofollow');
  });
});
