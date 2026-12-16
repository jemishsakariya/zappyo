/**
 * P4-BE-09: scheduled publishing of CMS pages and blog posts against a real database, on a manual clock —
 * `POST …/schedule` (a future time, not on a published item, the legal-review confirmation for pages), the
 * internal routes the worker calls every minute (publish once at the right time, never twice, never a post
 * unpublished meanwhile), the audit entries and the website refresh.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminBlogPostSchema,
  AdminPageSchema,
  dataOf,
  ErrorBodySchema,
  INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH,
  INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH,
  ScheduledContentPublishResultSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminBlogPost,
  type AdminPage,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { buildTestApp, TEST_INTERNAL_SECRET, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { createManualClock } from '../../src/common/time/clock.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const clock = createManualClock(new Date());
const PostBody = dataOf(AdminBlogPostSchema);
const PageBody = dataOf(AdminPageSchema);
const ResultBody = dataOf(ScheduledContentPublishResultSchema);
const MINUTE_MS = 60_000;

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({
    database: database.client,
    redis,
    environment: STORAGE_ENV,
    clock,
  });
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

function send(method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) {
  return testApp.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: method === 'GET' ? {} : admin.writeHeaders,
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

/** What the worker's minute job does: one call per content type, with the internal secret. */
async function runWorker(path: string, secret = TEST_INTERNAL_SECRET): Promise<string[]> {
  const response = await testApp.app.inject({
    method: 'POST',
    url: path,
    headers: { 'x-internal-secret': secret },
  });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return ResultBody.parse(response.json()).data.published;
}

function inMinutes(minutes: number): string {
  return new Date(clock.now().getTime() + minutes * MINUTE_MS).toISOString();
}

async function createPost(): Promise<AdminBlogPost> {
  const response = ok(
    await send('POST', '/v1/admin/blog/posts', { title: `Scheduled ${unique()}` }),
    201,
  );
  return PostBody.parse(response.json()).data;
}

async function schedulePost(post: AdminBlogPost, minutes: number): Promise<AdminBlogPost> {
  const response = ok(
    await send('POST', `/v1/admin/blog/posts/${post.id}/schedule`, {
      updatedAt: post.updatedAt,
      publishAt: inMinutes(minutes),
    }),
  );
  return PostBody.parse(response.json()).data;
}

async function readPost(post: AdminBlogPost): Promise<AdminBlogPost> {
  return PostBody.parse(ok(await send('GET', `/v1/admin/blog/posts/${post.id}`)).json()).data;
}

describe('scheduling a post', () => {
  it('publishes it once, at its time, with an audit entry and a website refresh', async () => {
    const post = await createPost();
    const scheduled = await schedulePost(post, 10);
    expect(scheduled).toMatchObject({ status: 'SCHEDULED', scheduledPublishAt: inMinutes(10) });
    // Not public yet: nothing to refresh, and the public post is still 404.
    expect(testApp.cacheRefreshes).toEqual([]);
    expect((await testApp.app.inject(`/v1/blog/posts/${post.slug}`)).statusCode).toBe(404);

    clock.advance(9 * MINUTE_MS);
    expect(await runWorker(INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH)).not.toContain(post.id);
    expect((await readPost(post)).status).toBe('SCHEDULED');

    clock.advance(MINUTE_MS);
    expect(await runWorker(INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH)).toContain(post.id);
    const published = await readPost(post);
    expect(published).toMatchObject({
      status: 'PUBLISHED',
      publishedAt: clock.now().toISOString(),
      scheduledPublishAt: null,
    });
    expect(testApp.cacheRefreshes.flat()).toEqual(
      expect.arrayContaining(['blog', `blog-post:${post.slug}`, 'seo']),
    );
    expect((await testApp.app.inject(`/v1/blog/posts/${post.slug}`)).statusCode).toBe(200);
    const logged = await database.client.auditLog.findMany({
      where: { action: 'blog_posts.published', entityId: post.id },
    });
    expect(logged).toHaveLength(1);
    expect(logged[0]?.adminUserId).toBeNull();
    expect(logged[0]?.summary).toContain('as scheduled');

    // A second run publishes nothing more.
    clock.advance(MINUTE_MS);
    expect(await runWorker(INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH)).not.toContain(post.id);
    expect(
      await database.client.auditLog.count({
        where: { action: 'blog_posts.published', entityId: post.id },
      }),
    ).toBe(1);
  });

  it('leaves alone a post unpublished before its time', async () => {
    const scheduled = await schedulePost(await createPost(), 5);
    ok(
      await send('POST', `/v1/admin/blog/posts/${scheduled.id}/unpublish`, {
        updatedAt: scheduled.updatedAt,
      }),
    );
    clock.advance(6 * MINUTE_MS);
    expect(await runWorker(INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH)).not.toContain(scheduled.id);
    expect(await readPost(scheduled)).toMatchObject({
      status: 'UNPUBLISHED',
      scheduledPublishAt: null,
    });
  });

  it('refuses a time in the past and a post that is already published', async () => {
    const post = await createPost();
    const past = await send('POST', `/v1/admin/blog/posts/${post.id}/schedule`, {
      updatedAt: post.updatedAt,
      publishAt: inMinutes(-1),
    });
    expect(past.statusCode).toBe(400);

    const published = PostBody.parse(
      ok(
        await send('POST', `/v1/admin/blog/posts/${post.id}/publish`, {
          updatedAt: post.updatedAt,
        }),
      ).json(),
    ).data;
    const again = await send('POST', `/v1/admin/blog/posts/${post.id}/schedule`, {
      updatedAt: published.updatedAt,
      publishAt: inMinutes(5),
    });
    expect(errorCode(again)).toBe('INVALID_STATE_TRANSITION');
  });

  it('publishes a scheduled post by hand at once, and the run then leaves it alone', async () => {
    const scheduled = await schedulePost(await createPost(), 5);
    ok(
      await send('POST', `/v1/admin/blog/posts/${scheduled.id}/publish`, {
        updatedAt: scheduled.updatedAt,
      }),
    );
    const publishedAt = (await readPost(scheduled)).publishedAt;
    clock.advance(6 * MINUTE_MS);
    expect(await runWorker(INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH)).not.toContain(scheduled.id);
    expect((await readPost(scheduled)).publishedAt).toBe(publishedAt);
  });
});

describe('scheduling a page', () => {
  it('needs the legal-review confirmation, then publishes at its time', async () => {
    const created = PageBody.parse(
      ok(await send('POST', '/v1/admin/pages', { title: `Policy ${unique()}` }), 201).json(),
    ).data;
    await database.client.contentPage.update({
      where: { id: created.id },
      data: { needsLegalReview: true },
    });
    const page: AdminPage = PageBody.parse(
      ok(await send('GET', `/v1/admin/pages/${created.id}`)).json(),
    ).data;

    const refused = await send('POST', `/v1/admin/pages/${page.id}/schedule`, {
      updatedAt: page.updatedAt,
      publishAt: inMinutes(3),
    });
    expect(refused.statusCode).toBe(409);
    expect(errorCode(refused)).toBe('LEGAL_REVIEW_PENDING');

    const scheduled = PageBody.parse(
      ok(
        await send('POST', `/v1/admin/pages/${page.id}/schedule`, {
          updatedAt: page.updatedAt,
          publishAt: inMinutes(3),
          confirmLegalReviewPending: true,
        }),
      ).json(),
    ).data;
    expect(scheduled.status).toBe('SCHEDULED');
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'pages.scheduled', entityId: page.id },
    });
    expect(logged?.details).toMatchObject({ confirmedLegalReviewPending: true });

    clock.advance(3 * MINUTE_MS);
    expect(await runWorker(INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH)).toContain(page.id);
    expect(await runWorker(INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH)).not.toContain(page.id);
    expect((await testApp.app.inject(`/v1/pages/${page.slug}`)).statusCode).toBe(200);
    expect(testApp.cacheRefreshes.flat()).toEqual(
      expect.arrayContaining(['pages', `page:${page.slug}`, 'navigation', 'seo']),
    );
  });
});

describe('the internal routes', () => {
  it('answer only the worker’s secret', async () => {
    for (const path of [
      INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH,
      INTERNAL_PUBLISH_SCHEDULED_POSTS_PATH,
    ]) {
      const response = await testApp.app.inject({
        method: 'POST',
        url: path,
        headers: { 'x-internal-secret': 'wrong-secret' },
      });
      expect(response.statusCode, path).toBe(403);
    }
  });
});
