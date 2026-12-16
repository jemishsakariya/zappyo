/**
 * The SEO reports (P4-BE-05; kyp/backend/api-design.md, seo). `build` is called by the worker's
 * `build-seo-reports` job through the internal route: it checks every public page's metadata and every
 * link to this site in public content, then replaces the stored rows in one transaction, so a reader never
 * sees half a report and a second build gives the same rows. The admin routes read the rows and ask for a
 * new build.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  BUILD_SEO_REPORTS,
  type ListSeoReportQuery,
  type SeoEntityType,
  type SeoReportItem,
  type SeoReportsBuildResult,
  type SeoReportStatus,
  type SeoReportType,
} from '@zappyo/validation';

import type { Clock } from '../../common/time/clock.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import { originOf, ownSiteLinksOf } from './reports.links.js';
import { reportsRepository, type ReportRowValues } from './reports.repository.js';
import { metadataProblemsOf, type MetadataCandidate } from './reports.rules.js';
import type { SeoResolver } from './seo.resolver.js';
import { plainTextOf } from './seo.rules.js';
import { categorySubject, tagSubject } from './seo.subjects.js';

export interface SeoReportsService {
  build(): Promise<SeoReportsBuildResult>;
  list(reportType: SeoReportType, query: ListSeoReportQuery): Promise<Page<SeoReportItem>>;
  status(): Promise<SeoReportStatus>;
  /** Queues a build now (one at a time). */
  requestCheck(context: RequestContext): Promise<void>;
}

export interface SeoReportsServiceDependencies {
  database: DatabaseClient;
  resolver: Pick<SeoResolver, 'site' | 'settings'>;
  jobs: Pick<JobProducer, 'enqueue'>;
  clock: Clock;
  /** The website's origin (`WEB_ORIGIN`): full links to it count as links to this site. */
  webOrigin: string;
}

const TEMPLATE_OF = {
  GAME: 'game',
  COLLECTION: 'collection',
  CONTENT_PAGE: 'page',
  BLOG_POST: 'blogPost',
} as const;

function keyOf(entityType: string, entityId: string): string {
  return `${entityType}:${entityId}`;
}

export function createSeoReportsService({
  database,
  resolver,
  jobs,
  clock,
  webOrigin,
}: SeoReportsServiceDependencies): SeoReportsService {
  async function missingMetadataRows(): Promise<ReportRowValues[]> {
    const [site, settings, pages, categories, tags, overrides] = await Promise.all([
      resolver.site(),
      resolver.settings(),
      reportsRepository.metadataPages(database),
      reportsRepository.categoryPages(database),
      reportsRepository.tagPages(database),
      reportsRepository.overrides(database),
    ]);
    const candidates: Array<
      { page: { entityType: SeoEntityType; entityId: string } } & MetadataCandidate
    > = [
      ...pages.map((page) => ({
        page,
        subject: {
          template: TEMPLATE_OF[page.entityType],
          title: page.title,
          description: plainTextOf(page.ownDescription),
        },
        hasOwnImage: page.hasOwnImage,
        overrides: overrides.get(keyOf(page.entityType, page.entityId)) ?? null,
      })),
      ...categories.map((row) => ({
        page: { entityType: 'CATEGORY' as const, entityId: row.entityId },
        subject: categorySubject(
          {
            slug: row.slug,
            name: row.name,
            descriptionHtml: row.description,
            isVisible: true,
            isIndexable: true,
            gamesCount: 0,
            bannerUrl: null,
          },
          settings,
        ),
        hasOwnImage: row.hasOwnImage,
        overrides: overrides.get(keyOf('CATEGORY', row.entityId)) ?? null,
      })),
      ...tags.map((row) => ({
        page: { entityType: 'TAG' as const, entityId: row.entityId },
        subject: tagSubject(
          {
            slug: row.slug,
            name: row.name,
            description: row.description,
            isVisible: true,
            isIndexable: true,
            gamesCount: 0,
          },
          settings,
        ),
        hasOwnImage: row.hasOwnImage,
        overrides: overrides.get(keyOf('TAG', row.entityId)) ?? null,
      })),
    ];
    return candidates.flatMap((candidate) =>
      metadataProblemsOf(candidate, site).map(({ field, problem }) => ({
        reportType: 'MISSING_METADATA' as const,
        entityType: candidate.page.entityType,
        entityId: candidate.page.entityId,
        field,
        problem,
        linkPath: null,
      })),
    );
  }

  async function brokenLinkRows(): Promise<ReportRowValues[]> {
    const settings = await resolver.settings();
    const ownOrigins = new Set(
      [webOrigin, settings.canonicalOrigin ?? '']
        .map((origin) => originOf(origin))
        .filter((origin): origin is string => origin !== null),
    );
    const sources = await reportsRepository.linkSources(database);
    const verdicts = new Map<string, Awaited<ReturnType<typeof reportsRepository.linkProblemOf>>>();
    const rows: ReportRowValues[] = [];
    for (const source of sources) {
      for (const path of ownSiteLinksOf(source.html, ownOrigins)) {
        let problem = verdicts.get(path);
        if (problem === undefined) {
          problem = await reportsRepository.linkProblemOf(database, path);
          verdicts.set(path, problem);
        }
        if (problem !== null) {
          rows.push({
            reportType: 'BROKEN_LINK',
            entityType: source.entityType,
            entityId: source.entityId,
            field: source.field,
            problem,
            linkPath: path,
          });
        }
      }
    }
    return rows;
  }

  return {
    async build() {
      const [missing, broken] = await Promise.all([missingMetadataRows(), brokenLinkRows()]);
      const run = {
        checkedAt: clock.now(),
        missingMetadataCount: missing.length,
        brokenLinkCount: broken.length,
      };
      await runInTransaction(database, (transaction) =>
        reportsRepository.replaceReport(transaction, [...missing, ...broken], run),
      );
      return { missingMetadata: missing.length, brokenLinks: broken.length };
    },

    async list(reportType, { page, pageSize, entityType, problem }) {
      const filter = { reportType, entityType, problem };
      return paginate({ page, pageSize }, async (window) => {
        const [rows, total] = await Promise.all([
          reportsRepository.listRows(database, filter, window),
          reportsRepository.countRows(database, filter),
        ]);
        const names = await reportsRepository.namesOf(database, rows);
        return {
          total,
          items: rows.map((row) => ({
            id: row.id,
            reportType: row.reportType,
            entityType: row.entityType,
            entityId: row.entityId,
            name: names.get(keyOf(row.entityType, row.entityId)) ?? null,
            field: row.field,
            problem: row.problem,
            linkPath: row.linkPath,
            checkedAt: row.createdAt.toISOString(),
          })),
        };
      });
    },

    async status() {
      const run = await reportsRepository.lastRun(database);
      return {
        lastCheckedAt: run?.checkedAt.toISOString() ?? null,
        missingMetadataCount: run?.missingMetadataCount ?? 0,
        brokenLinkCount: run?.brokenLinkCount ?? 0,
      };
    },

    async requestCheck(context) {
      await jobs.enqueue(
        BUILD_SEO_REPORTS,
        {},
        { requestId: context.requestId, replaceFinished: true },
      );
    },
  };
}
