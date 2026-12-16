'use client';

import { ListSeoReportQuerySchema } from '@zappyo/validation';
import { Unlink } from 'lucide-react';
import { useMemo, useRef, type JSX } from 'react';

import { DataTable, type DataTableFilter } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useBrokenLinks, useReportStatus } from '../api/reports.queries';
import {
  BROKEN_LINK_REASONS,
  LINK_SOURCE_TYPE_LABELS,
  LINK_SOURCE_TYPES,
} from '../lib/seo-reports';

import { ReportCheckBar } from './report-check-bar';
import { brokenLinkColumns, reportItemName } from './reports.columns';

const FILTERS: readonly DataTableFilter[] = [
  {
    key: 'entityType',
    label: 'Found in',
    options: LINK_SOURCE_TYPES.map((type) => ({
      value: type,
      label: LINK_SOURCE_TYPE_LABELS[type],
    })),
  },
  {
    key: 'problem',
    label: 'Reason',
    options: [
      { value: 'NOT_FOUND', label: BROKEN_LINK_REASONS.NOT_FOUND },
      { value: 'UNPUBLISHED', label: BROKEN_LINK_REASONS.UNPUBLISHED },
    ],
  },
];

/**
 * `/seo/broken-links` (P4-AD-07; kyp/adminpanel/screens.md): links in public content to a page of this
 * site that does not exist or is not public, each with the item and the text that holds it, linked to
 * where it is fixed.
 */
export function BrokenLinksScreen(): JSX.Element {
  const state = useUrlTableState(ListSeoReportQuerySchema);
  const query = useBrokenLinks(state.params);
  const status = useReportStatus();
  const heading = useRef<HTMLHeadingElement>(null);
  const columns = useMemo(() => brokenLinkColumns(), []);
  const neverChecked = status.data?.lastCheckedAt === null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Broken links"
        headingRef={heading}
        description="Links in public games, categories, collections, pages, posts and FAQ answers to a page of this site that does not exist or that visitors cannot see. A link that a redirect moves on is not broken."
      />
      <ReportCheckBar />
      <DataTable
        label="Broken links"
        subject="the broken links report"
        columns={columns}
        query={query}
        state={state}
        getRowId={(row) => row.id}
        getRowLabel={reportItemName}
        filters={FILTERS}
        fallbackFocusTo={heading}
        emptyIcon={<Unlink />}
        emptyTitle={neverChecked ? 'Not checked yet' : 'No broken links'}
        emptyHint={
          neverChecked
            ? 'The report is built once a day. Choose “Check again” to build it now.'
            : 'Every link in public content leads to a page visitors can see.'
        }
      />
    </div>
  );
}
