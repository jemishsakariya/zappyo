/**
 * Database reads and writes of the SEO reports (P4-BE-05): the pages to check, the HTML to scan, what a
 * link's path leads to, and the stored rows. Only what the public sees is checked: public games, visible
 * categories and tags, and published collections, pages and posts (for metadata also only indexable ones),
 * plus visible FAQs in visible groups.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import {
  matchPublicPath,
  type SeoEntityType,
  type SeoReportProblem,
  type SeoReportType,
} from '@zappyo/validation';

import { PUBLIC_GAME_WHERE, VISIBLE_CATALOGUE_WHERE } from '../../common/catalogue/public-games.js';
import { isLivePath } from './redirects.store.js';
import type { ReportOverrides } from './reports.rules.js';

type Database = DatabaseClient | Transaction;

const READY_IMAGE = { status: 'READY', deletedAt: null } as const;
const READY_SELECT = { status: true, deletedAt: true } as const;
const PUBLISHED = { status: 'PUBLISHED', deletedAt: null } as const;
const GAME_SHARE_ROLES: Array<'SOCIAL' | 'FEATURED' | 'THUMBNAIL'> = [
  'SOCIAL',
  'FEATURED',
  'THUMBNAIL',
];
/** The game fields that hold HTML, as the report names them. */
const GAME_HTML_FIELDS = [
  'longDescriptionHtml',
  'howToPlayHtml',
  'featuresHtml',
  'tipsHtml',
  'additionalContentHtml',
] as const;

/** One page whose metadata is checked, with what it brings of its own. */
export interface MetadataPage {
  entityType: 'GAME' | 'COLLECTION' | 'CONTENT_PAGE' | 'BLOG_POST';
  entityId: string;
  title: string;
  /** Its own description text, before any site default. */
  ownDescription: string;
  hasOwnImage: boolean;
}

/** The categories and tags bring their raw fields; the service turns them into subjects. */
export interface CataloguePage {
  entityId: string;
  slug: string;
  name: string;
  description: string;
  hasOwnImage: boolean;
}

/** One stored HTML field to scan for links. */
export interface LinkSource {
  entityType: SeoEntityType;
  entityId: string;
  field: string;
  html: string;
}

/** A row to store. */
export interface ReportRowValues {
  reportType: SeoReportType;
  entityType: SeoEntityType;
  entityId: string;
  field: string;
  problem: SeoReportProblem;
  linkPath: string | null;
}

export interface ReportRow extends ReportRowValues {
  id: string;
  createdAt: Date;
}

export interface ReportRun {
  checkedAt: Date;
  missingMetadataCount: number;
  brokenLinkCount: number;
}

export interface ReportListFilter {
  reportType: SeoReportType;
  entityType?: SeoEntityType | undefined;
  problem?: SeoReportProblem | undefined;
}

function reportWhere({ reportType, entityType, problem }: ReportListFilter) {
  return {
    reportType,
    ...(entityType === undefined ? {} : { entityType }),
    ...(problem === undefined ? {} : { problem }),
  };
}

const REPORT_ORDER = [
  { entityType: 'asc' as const },
  { entityId: 'asc' as const },
  { field: 'asc' as const },
  { linkPath: 'asc' as const },
];

/** Whether a row with this slug exists at all, public or not (a draft, a hidden item, a binned game). */
async function existsHidden(client: Database, path: string): Promise<boolean> {
  const match = matchPublicPath(path);
  if (match === null || match.kind === 'fixed') {
    return false;
  }
  const where = { slug: match.slug };
  const select = { id: true } as const;
  switch (match.kind) {
    case 'game':
      return (await client.game.findFirst({ where, select })) !== null;
    case 'category':
      return (await client.category.findFirst({ where, select })) !== null;
    case 'tag':
      return (await client.tag.findFirst({ where, select })) !== null;
    case 'collection':
      return (await client.collection.findFirst({ where, select })) !== null;
    case 'cmsPage':
      return (await client.contentPage.findFirst({ where, select })) !== null;
    case 'blogPost':
      return (await client.blogPost.findFirst({ where, select })) !== null;
    case 'blogCategory':
      return false;
  }
}

export const reportsRepository = {
  async metadataPages(client: Database): Promise<MetadataPage[]> {
    const [games, collections, pages, posts] = await Promise.all([
      client.game.findMany({
        where: { ...PUBLIC_GAME_WHERE, isIndexable: true },
        select: {
          id: true,
          title: true,
          shortDescription: true,
          media: {
            where: { role: { in: GAME_SHARE_ROLES }, mediaAsset: READY_IMAGE },
            select: { role: true },
            take: 1,
          },
        },
      }),
      client.collection.findMany({
        where: { ...PUBLISHED, isIndexable: true },
        select: {
          id: true,
          title: true,
          descriptionHtml: true,
          coverMedia: { select: READY_SELECT },
        },
      }),
      client.contentPage.findMany({
        where: { ...PUBLISHED, isIndexable: true },
        select: { id: true, title: true, contentHtml: true },
      }),
      client.blogPost.findMany({
        where: { ...PUBLISHED, isIndexable: true },
        select: {
          id: true,
          title: true,
          excerpt: true,
          contentHtml: true,
          featuredMedia: { select: READY_SELECT },
        },
      }),
    ]);
    return [
      ...games.map((game) => ({
        entityType: 'GAME' as const,
        entityId: game.id,
        title: game.title,
        ownDescription: game.shortDescription,
        hasOwnImage: game.media.length > 0,
      })),
      ...collections.map((collection) => ({
        entityType: 'COLLECTION' as const,
        entityId: collection.id,
        title: collection.title,
        ownDescription: collection.descriptionHtml,
        hasOwnImage: isReady(collection.coverMedia),
      })),
      ...pages.map((page) => ({
        entityType: 'CONTENT_PAGE' as const,
        entityId: page.id,
        title: page.title,
        ownDescription: page.contentHtml,
        hasOwnImage: false,
      })),
      ...posts.map((post) => ({
        entityType: 'BLOG_POST' as const,
        entityId: post.id,
        title: post.title,
        ownDescription: post.excerpt.trim() === '' ? post.contentHtml : post.excerpt,
        hasOwnImage: isReady(post.featuredMedia),
      })),
    ];
  },

  async categoryPages(client: Database): Promise<CataloguePage[]> {
    const rows = await client.category.findMany({
      where: { ...VISIBLE_CATALOGUE_WHERE, isIndexable: true },
      select: {
        id: true,
        slug: true,
        name: true,
        descriptionHtml: true,
        bannerMedia: { select: READY_SELECT },
      },
    });
    return rows.map((row) => ({
      entityId: row.id,
      slug: row.slug,
      name: row.name,
      description: row.descriptionHtml,
      hasOwnImage: isReady(row.bannerMedia),
    }));
  },

  async tagPages(client: Database): Promise<CataloguePage[]> {
    const rows = await client.tag.findMany({
      where: { ...VISIBLE_CATALOGUE_WHERE, isIndexable: true },
      select: { id: true, slug: true, name: true, description: true },
    });
    return rows.map((row) => ({
      entityId: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      hasOwnImage: false,
    }));
  },

  /** Every item's override row, keyed `{entityType}:{entityId}`. */
  async overrides(client: Database): Promise<Map<string, ReportOverrides>> {
    const rows = await client.seoMetadata.findMany({
      where: { entityId: { not: null } },
      select: {
        entityType: true,
        entityId: true,
        metaTitle: true,
        metaDescription: true,
        ogImageMedia: { select: READY_SELECT },
      },
    });
    return new Map(
      rows.map((row) => [
        `${row.entityType}:${row.entityId ?? ''}`,
        {
          metaTitle: row.metaTitle,
          metaDescription: row.metaDescription,
          hasImage: isReady(row.ogImageMedia),
        },
      ]),
    );
  },

  async linkSources(client: Database): Promise<LinkSource[]> {
    const [games, categories, collections, pages, posts, faqs] = await Promise.all([
      client.game.findMany({
        where: PUBLIC_GAME_WHERE,
        select: {
          id: true,
          longDescriptionHtml: true,
          howToPlayHtml: true,
          featuresHtml: true,
          tipsHtml: true,
          additionalContentHtml: true,
        },
      }),
      client.category.findMany({
        where: VISIBLE_CATALOGUE_WHERE,
        select: { id: true, descriptionHtml: true },
      }),
      client.collection.findMany({
        where: PUBLISHED,
        select: { id: true, descriptionHtml: true },
      }),
      client.contentPage.findMany({ where: PUBLISHED, select: { id: true, contentHtml: true } }),
      client.blogPost.findMany({ where: PUBLISHED, select: { id: true, contentHtml: true } }),
      client.faq.findMany({
        where: { isVisible: true, group: { isVisible: true } },
        select: {
          id: true,
          answerHtml: true,
          group: { select: { id: true, gameId: true, categoryId: true } },
        },
      }),
    ]);
    const sources: LinkSource[] = [];
    for (const game of games) {
      for (const field of GAME_HTML_FIELDS) {
        const html = game[field];
        sources.push({ entityType: 'GAME', entityId: game.id, field, html });
      }
    }
    for (const row of categories) {
      sources.push({
        entityType: 'CATEGORY',
        entityId: row.id,
        field: 'descriptionHtml',
        html: row.descriptionHtml,
      });
    }
    for (const row of collections) {
      sources.push({
        entityType: 'COLLECTION',
        entityId: row.id,
        field: 'descriptionHtml',
        html: row.descriptionHtml,
      });
    }
    for (const row of pages) {
      sources.push({
        entityType: 'CONTENT_PAGE',
        entityId: row.id,
        field: 'contentHtml',
        html: row.contentHtml,
      });
    }
    for (const row of posts) {
      sources.push({
        entityType: 'BLOG_POST',
        entityId: row.id,
        field: 'contentHtml',
        html: row.contentHtml,
      });
    }
    for (const faq of faqs) {
      sources.push({ ...faqOwnerOf(faq.group), field: `faq:${faq.id}`, html: faq.answerHtml });
    }
    return sources;
  },

  /**
   * What is wrong with a link's path: `null` when the website shows a page there or a redirect moves it on;
   * `UNPUBLISHED` when its item exists but the public cannot see it; else `NOT_FOUND`.
   */
  async linkProblemOf(
    client: Database,
    path: string,
  ): Promise<Extract<SeoReportProblem, 'NOT_FOUND' | 'UNPUBLISHED'> | null> {
    if (await isLivePath(client, path)) {
      return null;
    }
    const redirect = await client.urlRedirect.findUnique({
      where: { fromPath: path },
      select: { id: true },
    });
    if (redirect !== null) {
      return null;
    }
    return (await existsHidden(client, path)) ? 'UNPUBLISHED' : 'NOT_FOUND';
  },

  /** Replaces every stored row and the run record with this build's. */
  async replaceReport(
    client: Database,
    rows: readonly ReportRowValues[],
    run: ReportRun,
  ): Promise<void> {
    await client.seoReportItem.deleteMany({});
    await client.seoReportItem.createMany({
      data: rows.map((row) => ({ ...row, createdAt: run.checkedAt })),
    });
    await client.seoReportRun.deleteMany({});
    await client.seoReportRun.create({ data: run });
  },

  async lastRun(client: Database): Promise<ReportRun | null> {
    return client.seoReportRun.findFirst({
      orderBy: { checkedAt: 'desc' },
      select: { checkedAt: true, missingMetadataCount: true, brokenLinkCount: true },
    });
  },

  async countRows(client: Database, filter: ReportListFilter): Promise<number> {
    return client.seoReportItem.count({ where: reportWhere(filter) });
  },

  async listRows(
    client: Database,
    filter: ReportListFilter,
    window: { skip: number; take: number },
  ): Promise<ReportRow[]> {
    const rows = await client.seoReportItem.findMany({
      where: reportWhere(filter),
      orderBy: REPORT_ORDER,
      ...window,
    });
    return rows.map((row) => ({
      id: row.id,
      reportType: row.reportType,
      entityType: row.entityType,
      entityId: row.entityId,
      field: row.field,
      problem: problemOf(row.problem),
      linkPath: row.linkPath,
      createdAt: row.createdAt,
    }));
  },

  /** The current title or name of each item the rows name, keyed `{entityType}:{entityId}`. */
  async namesOf(
    client: Database,
    items: ReadonlyArray<{ entityType: SeoEntityType; entityId: string }>,
  ): Promise<Map<string, string>> {
    const idsOf = (type: SeoEntityType): string[] =>
      items.filter((item) => item.entityType === type).map((item) => item.entityId);
    const byId = { id: true } as const;
    const [games, categories, tags, collections, pages, posts, groups] = await Promise.all([
      client.game.findMany({
        where: { id: { in: idsOf('GAME') } },
        select: { ...byId, title: true },
      }),
      client.category.findMany({
        where: { id: { in: idsOf('CATEGORY') } },
        select: { ...byId, name: true },
      }),
      client.tag.findMany({ where: { id: { in: idsOf('TAG') } }, select: { ...byId, name: true } }),
      client.collection.findMany({
        where: { id: { in: idsOf('COLLECTION') } },
        select: { ...byId, title: true },
      }),
      client.contentPage.findMany({
        where: { id: { in: idsOf('CONTENT_PAGE') } },
        select: { ...byId, title: true },
      }),
      client.blogPost.findMany({
        where: { id: { in: idsOf('BLOG_POST') } },
        select: { ...byId, title: true },
      }),
      client.faqGroup.findMany({
        where: { id: { in: idsOf('STATIC_ROUTE') } },
        select: { ...byId, title: true },
      }),
    ]);
    const names = new Map<string, string>();
    const add = (type: SeoEntityType, id: string, name: string): void => {
      names.set(`${type}:${id}`, name);
    };
    games.forEach((row) => add('GAME', row.id, row.title));
    categories.forEach((row) => add('CATEGORY', row.id, row.name));
    tags.forEach((row) => add('TAG', row.id, row.name));
    collections.forEach((row) => add('COLLECTION', row.id, row.title));
    pages.forEach((row) => add('CONTENT_PAGE', row.id, row.title));
    posts.forEach((row) => add('BLOG_POST', row.id, row.title));
    groups.forEach((row) => add('STATIC_ROUTE', row.id, row.title));
    return names;
  },
};

function isReady(media: { status: string; deletedAt: Date | null } | null): boolean {
  return media !== null && media.status === READY_IMAGE.status && media.deletedAt === null;
}

/** The page an FAQ answer shows on: its game or category, else the FAQ group (site or developer FAQ). */
function faqOwnerOf(group: { id: string; gameId: string | null; categoryId: string | null }): {
  entityType: SeoEntityType;
  entityId: string;
} {
  if (group.gameId !== null) {
    return { entityType: 'GAME', entityId: group.gameId };
  }
  if (group.categoryId !== null) {
    return { entityType: 'CATEGORY', entityId: group.categoryId };
  }
  return { entityType: 'STATIC_ROUTE', entityId: group.id };
}

function problemOf(value: string): SeoReportProblem {
  switch (value) {
    case 'MISSING':
    case 'TOO_LONG':
    case 'NOT_FOUND':
    case 'UNPUBLISHED':
      return value;
    default:
      throw new Error(`Unknown SEO report problem ${value}.`);
  }
}
