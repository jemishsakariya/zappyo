import type { AdminPage, AdminPageSummary, ListPagesQuery } from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/** Sample CMS pages for the pages tests. */

const EDITOR = { id: '01900000-0000-7000-8000-0000000000ad', displayName: 'Rita Editor' };

/** About us: published, in the footer, last saved by Rita Editor. */
export function samplePageSummary(overrides: Partial<AdminPageSummary> = {}): AdminPageSummary {
  const id = overrides.id ?? 'about';
  return {
    id,
    slug: id,
    title: 'About us',
    status: 'PUBLISHED',
    templateKey: 'default',
    showInHeader: false,
    showInFooter: true,
    needsLegalReview: false,
    isIndexable: true,
    publishedAt: '2026-12-01T10:00:00.000Z',
    scheduledPublishAt: null,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    deletedAt: null,
    updatedBy: EDITOR,
    ...overrides,
  };
}

/** About us with its content, as the editor loads it. */
export function samplePage(overrides: Partial<AdminPage> = {}): AdminPage {
  return {
    ...samplePageSummary(),
    contentJson: null,
    contentHtml: '<p>We make games.</p>',
    revisionNumber: 3,
    ...overrides,
  };
}

/** Answers a list request as the API would: the pages matching `q` and `status`, one page. */
export function pagesPage(
  pages: readonly AdminPageSummary[],
  params: ListPagesQuery,
): ListResult<AdminPageSummary> {
  const q = params.q?.toLowerCase();
  const matching = pages.filter(
    (page) =>
      (q === undefined || page.title.toLowerCase().includes(q) || page.slug.includes(q)) &&
      (params.status === undefined || page.status === params.status),
  );
  const start = (params.page - 1) * params.pageSize;
  return {
    data: matching.slice(start, start + params.pageSize),
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / params.pageSize),
    },
  };
}
