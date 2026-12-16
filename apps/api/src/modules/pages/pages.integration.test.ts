/**
 * P4-BE-06: CMS pages against a real database — create, edit, publish and unpublish with the stale-edit
 * check and the audit log; reserved slugs; revisions on every save and restoring one; the shared hostile
 * rich-text set stored harmless; the public page (drafts are 404) with its `seo` block; the redirect left by
 * a published page's new slug; cache refreshes; permission refusals.
 */
import { randomBytes } from 'node:crypto';

import { findUnsafeRichText, HOSTILE_RICH_TEXT } from '@zappyo/test-fixtures';
import {
  AdminPageSchema,
  AdminPageSummarySchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  PageRevisionSchema,
  PageRevisionSummarySchema,
  PublicPageSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminPage,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const PageBody = dataOf(AdminPageSchema);
const PagesBody = listOf(AdminPageSummarySchema);
const RevisionsBody = listOf(PageRevisionSummarySchema);
const RevisionBody = dataOf(PageRevisionSchema);
const PublicBody = dataOf(PublicPageSchema);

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
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
  as = admin,
) {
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

async function createPage(body: object = {}): Promise<AdminPage> {
  const response = ok(
    await send('POST', '/v1/admin/pages', { title: `Page ${unique()}`, ...body }),
    201,
  );
  return PageBody.parse(response.json()).data;
}

async function edit(page: AdminPage, change: object): Promise<AdminPage> {
  const response = ok(
    await send('PATCH', `/v1/admin/pages/${page.id}`, { ...change, updatedAt: page.updatedAt }),
  );
  return PageBody.parse(response.json()).data;
}

async function publish(page: AdminPage, body: object = {}): Promise<AdminPage> {
  const response = ok(
    await send('POST', `/v1/admin/pages/${page.id}/publish`, {
      updatedAt: page.updatedAt,
      ...body,
    }),
  );
  return PageBody.parse(response.json()).data;
}

async function revisionsOf(page: AdminPage) {
  const response = ok(await send('GET', `/v1/admin/pages/${page.id}/revisions`));
  return RevisionsBody.parse(response.json());
}

describe('creating and editing pages', () => {
  it('creates a draft with a slug from the title, revision 1 and an audit entry', async () => {
    const title = `About ${unique()}`;
    const page = await createPage({ title, contentHtml: '<p>Hello</p>', showInFooter: true });
    expect(page).toMatchObject({
      slug: title.toLowerCase().replace(' ', '-'),
      status: 'DRAFT',
      contentHtml: '<p>Hello</p>',
      showInHeader: false,
      showInFooter: true,
      needsLegalReview: false,
      isIndexable: true,
      publishedAt: null,
      revisionNumber: 1,
      updatedBy: { id: admin.adminUserId },
    });
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'pages.created', entityId: page.id },
    });
    expect(logged?.adminUserId).toBe(admin.adminUserId);
    // A draft is not on the website: nothing to refresh.
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it.each(['games', 'category', 'api', 'blog', 'admin', 'search'])(
    'refuses the reserved slug %s',
    async (slug) => {
      const response = await send('POST', '/v1/admin/pages', { title: 'Clash', slug });
      expect(response.statusCode).toBe(400);
      expect(errorCode(response)).toBe('VALIDATION_ERROR');
    },
  );

  it('refuses a title whose slug is reserved, and a reserved slug on edit', async () => {
    const fromTitle = await send('POST', '/v1/admin/pages', { title: 'Games' });
    expect(fromTitle.statusCode).toBe(400);
    const page = await createPage();
    const renamed = await send('PATCH', `/v1/admin/pages/${page.id}`, {
      slug: 'blog',
      updatedAt: page.updatedAt,
    });
    expect(renamed.statusCode).toBe(400);
  });

  it('answers 409 SLUG_TAKEN for a slug another page uses', async () => {
    const first = await createPage();
    const response = await send('POST', '/v1/admin/pages', { title: 'Copy', slug: first.slug });
    expect(response.statusCode).toBe(409);
    expect(errorCode(response)).toBe('SLUG_TAKEN');
  });

  it('refuses an edit made on an older copy with 409 STALE_UPDATE', async () => {
    const page = await createPage();
    await edit(page, { title: 'Newer' });
    const stale = await send('PATCH', `/v1/admin/pages/${page.id}`, {
      title: 'Older',
      updatedAt: page.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');
  });

  it('keeps the editor document and empties it on request', async () => {
    const document = { type: 'doc', content: [{ type: 'paragraph', text: 'Hi' }] };
    const page = await createPage({ contentJson: document });
    expect(page.contentJson).toEqual(document);
    const cleared = await edit(page, { contentJson: null });
    expect(cleared.contentJson).toBeNull();
  });

  it('lists pages with filters and the admin who saved last', async () => {
    const marker = unique();
    const page = await createPage({ title: `Listed ${marker}` });
    const published = await publish(await createPage({ title: `Listed ${marker} two` }));
    const all = PagesBody.parse(
      ok(await send('GET', `/v1/admin/pages?q=${marker}`)).json(),
    ).data.map((item) => item.id);
    expect(all.sort()).toEqual([page.id, published.id].sort());
    const onlyPublished = PagesBody.parse(
      ok(await send('GET', `/v1/admin/pages?q=${marker}&status=PUBLISHED`)).json(),
    );
    expect(onlyPublished.data.map((item) => [item.id, item.updatedBy?.id])).toEqual([
      [published.id, admin.adminUserId],
    ]);
  });
});

describe('the shared hostile rich-text set (P4-PL-02)', () => {
  it('is stored harmless, in the page, its revisions and the public answer', async () => {
    let page = await createPage();
    for (const { name, html, mustKeep } of HOSTILE_RICH_TEXT) {
      page = await edit(page, { contentHtml: html });
      expect(findUnsafeRichText(page.contentHtml), name).toEqual([]);
      if (mustKeep !== undefined) {
        expect(page.contentHtml, name).toContain(mustKeep);
      }
    }
    const stored = await database.client.contentRevision.findMany({
      where: { entityType: 'CONTENT_PAGE', entityId: page.id },
      select: { contentHtml: true },
    });
    expect(stored).toHaveLength(HOSTILE_RICH_TEXT.length + 1);
    for (const revision of stored) {
      expect(findUnsafeRichText(revision.contentHtml)).toEqual([]);
    }
    await edit(page, {
      contentHtml: HOSTILE_RICH_TEXT.map((item) => item.html).join('\n'),
    }).then(publish);
    const publicPage = PublicBody.parse(ok(await getPublic(`/v1/pages/${page.slug}`)).json()).data;
    expect(findUnsafeRichText(publicPage.contentHtml)).toEqual([]);
  });
});

describe('revisions', () => {
  it('adds one on every save, newest first, and restores an older one as a new revision', async () => {
    const page = await createPage({ title: 'First title', contentHtml: '<p>One</p>' });
    const second = await edit(page, { title: 'Second title', contentHtml: '<p>Two</p>' });
    const third = await edit(second, { contentHtml: '<p>Three</p>' });
    expect(third.revisionNumber).toBe(3);

    const history = await revisionsOf(third);
    expect(history.meta.total).toBe(3);
    expect(history.data.map((revision) => revision.revisionNumber)).toEqual([3, 2, 1]);
    const first = history.data[2];
    expect(first).toMatchObject({ title: 'First title', createdBy: { id: admin.adminUserId } });

    const viewed = RevisionBody.parse(
      ok(await send('GET', `/v1/admin/pages/${page.id}/revisions/${first?.id ?? ''}`)).json(),
    ).data;
    expect(viewed.contentHtml).toBe('<p>One</p>');

    const restored = PageBody.parse(
      ok(
        await send('POST', `/v1/admin/pages/${page.id}/revisions/${first?.id ?? ''}/restore`, {
          updatedAt: third.updatedAt,
        }),
      ).json(),
    ).data;
    expect(restored).toMatchObject({
      title: 'First title',
      contentHtml: '<p>One</p>',
      revisionNumber: 4,
    });
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'pages.revision_restored', entityId: page.id },
    });
    expect(logged?.details).toMatchObject({ restoredRevisionNumber: 1 });
  });

  it('refuses a stale restore and a revision of another page', async () => {
    const page = await createPage();
    const other = await createPage();
    const [otherRevision] = (await revisionsOf(other)).data;
    const wrong = await send(
      'POST',
      `/v1/admin/pages/${page.id}/revisions/${otherRevision?.id ?? ''}/restore`,
      { updatedAt: page.updatedAt },
    );
    expect(wrong.statusCode).toBe(404);
    const changed = await edit(page, { title: 'Moved on' });
    const [latest] = (await revisionsOf(changed)).data;
    const stale = await send(
      'POST',
      `/v1/admin/pages/${page.id}/revisions/${latest?.id ?? ''}/restore`,
      { updatedAt: page.updatedAt },
    );
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');
  });
});

describe('publishing and the public page', () => {
  it('answers 404 for a draft and shows a published page with its seo block', async () => {
    const page = await createPage({ title: 'Contact facts', contentHtml: '<p>Write to us.</p>' });
    expect((await getPublic(`/v1/pages/${page.slug}`)).statusCode).toBe(404);

    const published = await publish(page);
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).not.toBeNull();
    expect(testApp.cacheRefreshes).toEqual([['pages', `page:${page.slug}`, 'navigation', 'seo']]);

    const response = ok(await getPublic(`/v1/pages/${page.slug}`));
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const body = PublicBody.parse(response.json()).data;
    expect(body).toMatchObject({
      slug: page.slug,
      title: 'Contact facts',
      contentHtml: '<p>Write to us.</p>',
      isIndexable: true,
    });
    expect(body.seo).toMatchObject({
      canonicalPath: `/${page.slug}`,
      description: 'Write to us.',
      isIndexable: true,
    });
  });

  it('refuses to publish twice and to unpublish a draft', async () => {
    const page = await createPage();
    const draftUnpublish = await send('POST', `/v1/admin/pages/${page.id}/unpublish`, {
      updatedAt: page.updatedAt,
    });
    expect(draftUnpublish.statusCode).toBe(409);
    expect(errorCode(draftUnpublish)).toBe('INVALID_STATE_TRANSITION');
    const published = await publish(page);
    const again = await send('POST', `/v1/admin/pages/${page.id}/publish`, {
      updatedAt: published.updatedAt,
    });
    expect(errorCode(again)).toBe('INVALID_STATE_TRANSITION');
  });

  it('unpublishes: the public page is 404 again and the first publication time is kept', async () => {
    const published = await publish(await createPage());
    testApp.cacheRefreshes.length = 0;
    const unpublished = PageBody.parse(
      ok(
        await send('POST', `/v1/admin/pages/${published.id}/unpublish`, {
          updatedAt: published.updatedAt,
        }),
      ).json(),
    ).data;
    expect(unpublished).toMatchObject({
      status: 'UNPUBLISHED',
      publishedAt: published.publishedAt,
    });
    expect((await getPublic(`/v1/pages/${published.slug}`)).statusCode).toBe(404);
    expect(testApp.cacheRefreshes.flat()).toEqual(
      expect.arrayContaining([`page:${published.slug}`, 'seo']),
    );
  });

  it('asks to confirm publishing a page still marked for legal review', async () => {
    const page = await createPage();
    await database.client.contentPage.update({
      where: { id: page.id },
      data: { needsLegalReview: true, updatedAt: new Date(page.updatedAt) },
    });
    const refused = await send('POST', `/v1/admin/pages/${page.id}/publish`, {
      updatedAt: page.updatedAt,
    });
    expect(refused.statusCode).toBe(409);
    expect(errorCode(refused)).toBe('LEGAL_REVIEW_PENDING');
    const published = await publish(page, { confirmLegalReviewPending: true });
    expect(published).toMatchObject({ status: 'PUBLISHED', needsLegalReview: true });
    const cleared = await edit(published, { needsLegalReview: false });
    expect(cleared.needsLegalReview).toBe(false);
  });

  it('leaves a redirect from the old address when a published page changes slug', async () => {
    const published = await publish(await createPage());
    const oldSlug = published.slug;
    const newSlug = `moved-${unique()}`;
    testApp.cacheRefreshes.length = 0;
    await edit(published, { slug: newSlug });
    expect(testApp.cacheRefreshes).toEqual([
      ['pages', `page:${oldSlug}`, `page:${newSlug}`, 'navigation', 'seo'],
    ]);
    const redirect = await database.client.urlRedirect.findUnique({
      where: { fromPath: `/${oldSlug}` },
    });
    expect(redirect).toMatchObject({ toPath: `/${newSlug}`, statusCode: 301, isAutomatic: true });
    expect((await getPublic(`/v1/pages/${newSlug}`)).statusCode).toBe(200);

    // A new page taking the old address removes the automatic redirect.
    await createPage({ title: 'Reuse', slug: oldSlug });
    expect(
      await database.client.urlRedirect.findUnique({ where: { fromPath: `/${oldSlug}` } }),
    ).toBeNull();
  });
});

describe('deleting pages', () => {
  it('soft-deletes the page and its revisions, frees the slug and refreshes a public page', async () => {
    const published = await publish(await createPage());
    testApp.cacheRefreshes.length = 0;
    ok(await send('DELETE', `/v1/admin/pages/${published.id}`), 204);
    expect((await send('GET', `/v1/admin/pages/${published.id}`)).statusCode).toBe(404);
    expect((await getPublic(`/v1/pages/${published.slug}`)).statusCode).toBe(404);
    expect(
      await database.client.contentRevision.count({
        where: { entityType: 'CONTENT_PAGE', entityId: published.id },
      }),
    ).toBe(0);
    expect(testApp.cacheRefreshes.flat()).toContain(`page:${published.slug}`);
    await createPage({ title: 'Again', slug: published.slug });
  });
});

describe('permissions', () => {
  it('needs pages.manage for every admin route, and lets a page editor list media', async () => {
    const other = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    expect((await send('GET', '/v1/admin/pages', undefined, other)).statusCode).toBe(403);
    expect((await send('POST', '/v1/admin/pages', { title: 'Nope' }, other)).statusCode).toBe(403);
    const editor = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    expect((await send('GET', '/v1/admin/pages', undefined, editor)).statusCode).toBe(200);
    expect((await send('GET', '/v1/admin/media', undefined, editor)).statusCode).toBe(200);
  });

  it('lets an SEO Manager read one page for its SEO card, and nothing more (P4-AD-09)', async () => {
    const page = await createPage();
    const seoManager = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    const read = await send('GET', `/v1/admin/pages/${page.id}`, undefined, seoManager);
    expect(read.statusCode).toBe(200);
    const attempts = await Promise.all([
      send('GET', '/v1/admin/pages', undefined, seoManager),
      send(
        'PATCH',
        `/v1/admin/pages/${page.id}`,
        { title: 'x', updatedAt: page.updatedAt },
        seoManager,
      ),
      send('POST', `/v1/admin/pages/${page.id}/preview-token`, undefined, seoManager),
      send('DELETE', `/v1/admin/pages/${page.id}`, undefined, seoManager),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([403, 403, 403, 403]);
    const other = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    expect((await send('GET', `/v1/admin/pages/${page.id}`, undefined, other)).statusCode).toBe(
      403,
    );
  });
});
