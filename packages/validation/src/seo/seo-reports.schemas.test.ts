import { describe, expect, it } from 'vitest';

import { BUILD_SEO_REPORTS } from '../jobs/maintenance.jobs.js';
import { ListSeoReportQuerySchema, SeoReportItemSchema } from './seo-reports.schemas.js';

const ID = '0196a0a0-0000-7000-8000-000000000001';

describe('SEO report contracts', () => {
  it('reads the list filters and refuses unknown values', () => {
    expect(ListSeoReportQuerySchema.parse({ entityType: 'GAME', problem: 'UNPUBLISHED' })).toEqual({
      page: 1,
      pageSize: 24,
      entityType: 'GAME',
      problem: 'UNPUBLISHED',
    });
    expect(ListSeoReportQuerySchema.safeParse({ problem: 'BROKEN' }).success).toBe(false);
    expect(ListSeoReportQuerySchema.safeParse({ entityType: 'FAQ' }).success).toBe(false);
  });

  it('describes a broken link in an FAQ answer', () => {
    const row = {
      id: ID,
      reportType: 'BROKEN_LINK',
      entityType: 'STATIC_ROUTE',
      entityId: ID,
      name: 'Questions',
      field: `faq:${ID}`,
      problem: 'NOT_FOUND',
      linkPath: '/games/gone',
      checkedAt: '2026-12-16T05:00:00.000Z',
    };
    expect(SeoReportItemSchema.parse(row)).toEqual(row);
  });

  it('queues at most one report build at a time', () => {
    expect(BUILD_SEO_REPORTS.jobId?.({})).toBe('build-seo-reports');
    expect(BUILD_SEO_REPORTS.queue).toBe('maintenance');
  });
});
