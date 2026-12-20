/**
 * P4-BE-01: the Phase 4 content and SEO tables (kyp/backend/database-design.md sections 8 and 13): redirects,
 * revisions, FAQ groups, menus, SEO rows, the blog search column, and the triggers that delete rows without a
 * foreign key together with their item. Each test builds its own rows with unique keys.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createDatabaseClient, type DatabaseClient } from './client.js';
import { isUniqueConstraintError } from './errors.js';
import { createIsolatedDatabase, type IsolatedDatabase } from './testing/index.js';

let isolated: IsolatedDatabase;
let database: DatabaseClient;

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  database = createDatabaseClient({ url: isolated.url, poolMax: 2 });
});

afterAll(async () => {
  await database.$disconnect();
  await isolated.drop();
});

/** A random suffix of lowercase letters and digits, valid in slugs, keys and paths. */
function unique(): string {
  return randomBytes(6).toString('hex');
}

/** Wait for a promise to fail and return the error, so the test can look at it. */
async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the database to refuse the change, but it was accepted.');
}

async function createGame() {
  return database.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Test game',
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
}

async function createCategory() {
  return database.category.create({
    data: { slug: `category-${unique()}`, name: 'Test category' },
  });
}

async function createMenu() {
  return database.navigationMenu.create({
    data: { key: `menu-${unique()}`, location: 'FOOTER', title: 'Test menu' },
  });
}

async function seoRowCount(entityType: 'GAME' | 'CATEGORY' | 'CONTENT_PAGE', entityId: string) {
  return database.seoMetadata.count({ where: { entityType, entityId } });
}

describe('redirects', () => {
  it('keep one redirect per source path', async () => {
    const fromPath = `/game/old-${unique()}`;
    await database.urlRedirect.create({ data: { fromPath, toPath: '/game/new' } });

    const duplicate = database.urlRedirect.create({ data: { fromPath, toPath: '/game/other' } });
    expect(isUniqueConstraintError(await failureOf(duplicate))).toBe(true);
  });

  it('refuse a path that points at itself, a full URL, and a status other than 301 or 302', async () => {
    const path = `/game/${unique()}`;

    const selfLoop = database.urlRedirect.create({ data: { fromPath: path, toPath: path } });
    expect(String(await failureOf(selfLoop))).toContain('url_redirects_paths_check');

    const fullUrl = database.urlRedirect.create({
      data: { fromPath: path, toPath: 'https://elsewhere.example/' },
    });
    expect(String(await failureOf(fullUrl))).toContain('url_redirects_paths_check');

    const temporaryRedirect = database.urlRedirect.create({
      data: { fromPath: path, toPath: '/games', statusCode: 307 },
    });
    expect(String(await failureOf(temporaryRedirect))).toContain('url_redirects_status_code_check');
  });
});

describe('content revisions', () => {
  it('number each item’s revisions once, while another item may use the same numbers', async () => {
    const pageId = randomUUID();
    const revision = {
      entityType: 'CONTENT_PAGE',
      title: 'About',
      contentHtml: '<p>Hi</p>',
    } as const;
    await database.contentRevision.create({
      data: { ...revision, entityId: pageId, revisionNumber: 1 },
    });

    const sameNumber = database.contentRevision.create({
      data: { ...revision, entityId: pageId, revisionNumber: 1 },
    });
    expect(isUniqueConstraintError(await failureOf(sameNumber))).toBe(true);

    await database.contentRevision.create({
      data: { ...revision, entityId: pageId, revisionNumber: 2 },
    });
    await database.contentRevision.create({
      data: { ...revision, entityId: randomUUID(), revisionNumber: 1 },
    });
    await database.contentRevision.create({
      data: { ...revision, entityType: 'BLOG_POST', entityId: pageId, revisionNumber: 1 },
    });
    expect(await database.contentRevision.count({ where: { entityId: pageId } })).toBe(3);
  });
});

describe('FAQ groups', () => {
  it('have the owner their scope asks for, and no other', async () => {
    const game = await createGame();
    const category = await createCategory();
    const scopeCheck = 'faq_groups_owner_matches_scope_check';

    await database.faqGroup.create({
      data: { scope: 'GAME', gameId: game.id, title: 'Game help' },
    });
    await database.faqGroup.create({
      data: { scope: 'CATEGORY', categoryId: category.id, title: 'Category help' },
    });
    await database.faqGroup.create({ data: { scope: 'GLOBAL', title: 'Site help' } });
    await database.faqGroup.create({ data: { scope: 'DEVELOPER', title: 'Developer help' } });

    const gameWithoutGame = database.faqGroup.create({ data: { scope: 'GAME', title: 'x' } });
    expect(String(await failureOf(gameWithoutGame))).toContain(scopeCheck);

    const globalWithGame = database.faqGroup.create({
      data: { scope: 'GLOBAL', gameId: game.id, title: 'x' },
    });
    expect(String(await failureOf(globalWithGame))).toContain(scopeCheck);

    const gameWithCategory = database.faqGroup.create({
      data: { scope: 'GAME', gameId: game.id, categoryId: category.id, title: 'x' },
    });
    expect(String(await failureOf(gameWithCategory))).toContain(scopeCheck);

    const categoryWithGame = database.faqGroup.create({
      data: { scope: 'CATEGORY', gameId: game.id, title: 'x' },
    });
    expect(String(await failureOf(categoryWithGame))).toContain(scopeCheck);
  });
});

describe('menu items', () => {
  it('have a target that fits their link type', async () => {
    const menu = await createMenu();
    const targetCheck = 'navigation_items_target_matches_type_check';
    const item = { menuId: menu.id, label: 'Link' };

    await database.navigationItem.createMany({
      data: [
        { ...item, linkType: 'INTERNAL_PATH', target: '/games/new' },
        { ...item, linkType: 'EXTERNAL', target: 'https://social.example/zappyo' },
        { ...item, linkType: 'PAGE', target: randomUUID() },
      ],
    });

    const plainHttp = database.navigationItem.create({
      data: { ...item, linkType: 'EXTERNAL', target: 'http://social.example/' },
    });
    expect(String(await failureOf(plainHttp))).toContain(targetCheck);

    const relativePath = database.navigationItem.create({
      data: { ...item, linkType: 'INTERNAL_PATH', target: 'games' },
    });
    expect(String(await failureOf(relativePath))).toContain(targetCheck);

    const slugForId = database.navigationItem.create({
      data: { ...item, linkType: 'CATEGORY', target: 'action' },
    });
    expect(String(await failureOf(slugForId))).toContain(targetCheck);
  });
});

describe('SEO rows', () => {
  it('name an item by id or a fixed page by route key, once each', async () => {
    const ownerCheck = 'seo_metadata_owner_matches_type_check';
    const routeKey = `route-${unique()}`;
    await database.seoMetadata.create({ data: { entityType: 'STATIC_ROUTE', routeKey } });

    const sameRoute = database.seoMetadata.create({
      data: { entityType: 'STATIC_ROUTE', routeKey },
    });
    expect(isUniqueConstraintError(await failureOf(sameRoute))).toBe(true);

    const routeWithoutKey = database.seoMetadata.create({ data: { entityType: 'STATIC_ROUTE' } });
    expect(String(await failureOf(routeWithoutKey))).toContain(ownerCheck);

    const gameWithoutId = database.seoMetadata.create({ data: { entityType: 'GAME', routeKey } });
    expect(String(await failureOf(gameWithoutId))).toContain(ownerCheck);

    const game = await createGame();
    await database.seoMetadata.create({ data: { entityType: 'GAME', entityId: game.id } });
    const sameGame = database.seoMetadata.create({
      data: { entityType: 'GAME', entityId: game.id },
    });
    expect(isUniqueConstraintError(await failureOf(sameGame))).toBe(true);
  });

  it('keep a canonical to a path on this site', async () => {
    const fullUrl = database.seoMetadata.create({
      data: {
        entityType: 'GAME',
        entityId: randomUUID(),
        canonicalPath: 'https://elsewhere.example/a',
      },
    });
    expect(String(await failureOf(fullUrl))).toContain('seo_metadata_canonical_path_check');
  });
  it('store report rows whose problem fits their report (P4-BE-05)', async () => {
    const problemCheck = 'seo_report_items_problem_check';
    const base = { entityType: 'GAME' as const, entityId: randomUUID(), field: 'title' };
    await database.seoReportItem.create({
      data: { ...base, reportType: 'MISSING_METADATA', problem: 'MISSING' },
    });
    await database.seoReportItem.create({
      data: {
        ...base,
        field: 'longDescriptionHtml',
        reportType: 'BROKEN_LINK',
        problem: 'UNPUBLISHED',
        linkPath: '/games/x',
      },
    });
    for (const data of [
      { ...base, reportType: 'MISSING_METADATA' as const, problem: 'NOT_FOUND' },
      { ...base, reportType: 'MISSING_METADATA' as const, problem: 'MISSING', linkPath: '/a' },
      { ...base, reportType: 'BROKEN_LINK' as const, problem: 'NOT_FOUND' },
      { ...base, reportType: 'BROKEN_LINK' as const, problem: 'MISSING', linkPath: '/a' },
    ]) {
      expect(String(await failureOf(database.seoReportItem.create({ data })))).toContain(
        problemCheck,
      );
    }
    const negative = database.seoReportRun.create({
      data: { missingMetadataCount: -1, brokenLinkCount: 0 },
    });
    expect(String(await failureOf(negative))).toContain('seo_report_runs_counts_check');
  });
});

describe('rows without a foreign key', () => {
  it('go with a game deleted forever, with its FAQ groups, but stay while it is in the trash', async () => {
    const game = await createGame();
    await database.seoMetadata.create({
      data: { entityType: 'GAME', entityId: game.id, metaTitle: 'Play it' },
    });
    await database.seoReportItem.create({
      data: {
        reportType: 'MISSING_METADATA',
        entityType: 'GAME',
        entityId: game.id,
        field: 'title',
        problem: 'TOO_LONG',
      },
    });
    const group = await database.faqGroup.create({
      data: {
        scope: 'GAME',
        gameId: game.id,
        title: 'Help',
        faqs: { create: [{ question: 'How?', answerHtml: '<p>Like this.</p>' }] },
      },
    });

    await database.game.update({ where: { id: game.id }, data: { deletedAt: new Date() } });
    expect(await seoRowCount('GAME', game.id)).toBe(1);

    await database.game.delete({ where: { id: game.id } });
    expect(await seoRowCount('GAME', game.id)).toBe(0);
    expect(await database.seoReportItem.count({ where: { entityId: game.id } })).toBe(0);
    expect(await database.faqGroup.count({ where: { id: group.id } })).toBe(0);
    expect(await database.faq.count({ where: { groupId: group.id } })).toBe(0);
  });

  it('go with a category deleted or merged away, menu links included, and leave other rows alone', async () => {
    const category = await createCategory();
    const otherCategory = await createCategory();
    const menu = await createMenu();
    for (const item of [category, otherCategory]) {
      await database.seoMetadata.create({ data: { entityType: 'CATEGORY', entityId: item.id } });
      await database.navigationItem.create({
        data: { menuId: menu.id, label: 'Category', linkType: 'CATEGORY', target: item.id },
      });
    }

    await database.category.update({ where: { id: category.id }, data: { deletedAt: new Date() } });

    expect(await seoRowCount('CATEGORY', category.id)).toBe(0);
    expect(await database.navigationItem.count({ where: { target: category.id } })).toBe(0);
    expect(await seoRowCount('CATEGORY', otherCategory.id)).toBe(1);
    expect(await database.navigationItem.count({ where: { target: otherCategory.id } })).toBe(1);
  });

  /** A page with an SEO row, a report row, a menu link and a revision. */
  async function pageWithRows() {
    const page = await database.contentPage.create({
      data: { slug: `page-${unique()}`, title: 'About us', contentHtml: '<p>About</p>' },
    });
    const menu = await createMenu();
    await database.seoMetadata.create({ data: { entityType: 'CONTENT_PAGE', entityId: page.id } });
    await database.seoReportItem.create({
      data: {
        entityType: 'CONTENT_PAGE',
        entityId: page.id,
        field: 'metaTitle',
        reportType: 'MISSING_METADATA',
        problem: 'MISSING',
      },
    });
    await database.navigationItem.create({
      data: { menuId: menu.id, label: 'About', linkType: 'PAGE', target: page.id },
    });
    await database.contentRevision.create({
      data: {
        entityType: 'CONTENT_PAGE',
        entityId: page.id,
        revisionNumber: 1,
        title: page.title,
        contentHtml: page.contentHtml,
      },
    });
    return page;
  }

  it('leave a page in the bin its SEO row and revisions, and take its menu links and report rows (P8-BE-15)', async () => {
    const page = await pageWithRows();

    await database.contentPage.update({ where: { id: page.id }, data: { deletedAt: new Date() } });

    expect(await seoRowCount('CONTENT_PAGE', page.id)).toBe(1);
    expect(await database.contentRevision.count({ where: { entityId: page.id } })).toBe(1);
    expect(await database.navigationItem.count({ where: { target: page.id } })).toBe(0);
    expect(await database.seoReportItem.count({ where: { entityId: page.id } })).toBe(0);
  });

  it('go with a page deleted for good: its SEO row, menu links and revisions', async () => {
    const page = await pageWithRows();

    await database.contentPage.delete({ where: { id: page.id } });

    expect(await seoRowCount('CONTENT_PAGE', page.id)).toBe(0);
    expect(await database.navigationItem.count({ where: { target: page.id } })).toBe(0);
    expect(await database.contentRevision.count({ where: { entityId: page.id } })).toBe(0);
  });

  it('leave a post in the bin its SEO row and revisions, and take its report rows (P8-BE-15)', async () => {
    const post = await database.blogPost.create({
      data: { slug: `post-${unique()}`, title: 'News', contentHtml: '<p>News</p>' },
    });
    await database.seoMetadata.create({ data: { entityType: 'BLOG_POST', entityId: post.id } });
    await database.seoReportItem.create({
      data: {
        entityType: 'BLOG_POST',
        entityId: post.id,
        field: 'metaTitle',
        reportType: 'MISSING_METADATA',
        problem: 'MISSING',
      },
    });
    await database.contentRevision.create({
      data: {
        entityType: 'BLOG_POST',
        entityId: post.id,
        revisionNumber: 1,
        title: post.title,
        contentHtml: post.contentHtml,
      },
    });

    await database.blogPost.update({ where: { id: post.id }, data: { deletedAt: new Date() } });

    expect(await database.seoMetadata.count({ where: { entityId: post.id } })).toBe(1);
    expect(await database.contentRevision.count({ where: { entityId: post.id } })).toBe(1);
    expect(await database.seoReportItem.count({ where: { entityId: post.id } })).toBe(0);
  });
});

describe('pages and posts', () => {
  it('refuse a duplicate live slug, a published page without its time, and a bad slug', async () => {
    const slug = `page-${unique()}`;
    await database.contentPage.create({ data: { slug, title: 'One' } });
    const duplicate = database.contentPage.create({ data: { slug, title: 'Two' } });
    expect(isUniqueConstraintError(await failureOf(duplicate))).toBe(true);

    const published = database.contentPage.create({
      data: { slug: `page-${unique()}`, title: 'Live', status: 'PUBLISHED' },
    });
    expect(String(await failureOf(published))).toContain('content_pages_published_has_time_check');

    const badSlug = database.blogPost.create({ data: { slug: 'Not A Slug', title: 'Post' } });
    expect(String(await failureOf(badSlug))).toContain('blog_posts_slug_format_check');
  });

  it('find a post by words of its title, excerpt and text, but not by its HTML tags', async () => {
    const post = await database.blogPost.create({
      data: {
        slug: `post-${unique()}`,
        title: 'Puzzle strategies',
        excerpt: 'Short guide',
        contentHtml: '<p class="lead">Rotate every <strong>tile</strong> first.</p>',
      },
    });

    async function searchFinds(query: string): Promise<boolean> {
      const rows = await database.$queryRaw<{ found: boolean }[]>`
        SELECT search_vector @@ websearch_to_tsquery('english', ${query}) AS found
          FROM blog_posts WHERE id = ${post.id}::uuid`;
      return rows[0]?.found ?? false;
    }

    expect(await searchFinds('puzzle')).toBe(true);
    expect(await searchFinds('guide')).toBe(true);
    expect(await searchFinds('tiles')).toBe(true);
    expect(await searchFinds('lead')).toBe(false);
    expect(await searchFinds('strong')).toBe(false);
  });

  it('keep a blog category from being deleted while it has posts', async () => {
    const blogCategory = await database.blogCategory.create({
      data: { slug: `news-${unique()}`, name: 'News' },
    });
    await database.blogPost.create({
      data: { slug: `post-${unique()}`, title: 'Post', blogCategoryId: blogCategory.id },
    });

    const remove = database.blogCategory.delete({ where: { id: blogCategory.id } });
    expect(String(await failureOf(remove))).toMatch(/foreign key|Foreign key/);
  });
});
