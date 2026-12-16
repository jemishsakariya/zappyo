'use client';

import { ListSeoReportQuerySchema } from '@zappyo/validation';
import { FileSearch } from 'lucide-react';
import { useMemo, useRef, type JSX } from 'react';

import { DataTable, type DataTableFilter } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useMissingMetadata, useReportStatus } from '../api/reports.queries';
import { ENTITY_TYPE_LABELS, METADATA_ENTITY_TYPES } from '../lib/seo-reports';

import { missingMetadataColumns } from './missing-metadata.columns';
import { ReportCheckBar } from './report-check-bar';

const FILTERS: readonly DataTableFilter[] = [
  {
    key: 'entityType',
    label: 'Type',
    options: METADATA_ENTITY_TYPES.map((type) => ({
      value: type,
      label: ENTITY_TYPE_LABELS[type],
    })),
  },
  {
    key: 'problem',
    label: 'Problem',
    options: [
      { value: 'MISSING', label: 'Missing' },
      { value: 'TOO_LONG', label: 'Too long' },
    ],
  },
];

/**
 * `/seo/missing-metadata` (P4-AD-06; kyp/adminpanel/screens.md): public, indexable items whose meta title
 * is too long, or that have no meta description or no image for sharing, each linked to where it is fixed.
 */
export function MissingMetadataScreen(): JSX.Element {
  const state = useUrlTableState(ListSeoReportQuerySchema);
  const query = useMissingMetadata(state.params);
  const status = useReportStatus();
  const heading = useRef<HTMLHeadingElement>(null);
  const columns = useMemo(() => missingMetadataColumns(), []);
  const neverChecked = status.data?.lastCheckedAt === null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Missing metadata"
        headingRef={heading}
        description="Public pages without a meta description or an image for sharing, or with a meta title or description too long to show in full. An empty meta title is fine: the page’s own name is used."
      />
      <ReportCheckBar />
      <DataTable
        label="Missing metadata"
        subject="the missing metadata report"
        columns={columns}
        query={query}
        state={state}
        getRowId={(row) => row.id}
        getRowLabel={(row) => row.name ?? '(deleted)'}
        filters={FILTERS}
        fallbackFocusTo={heading}
        emptyIcon={<FileSearch />}
        emptyTitle={neverChecked ? 'Not checked yet' : 'Nothing is missing'}
        emptyHint={
          neverChecked
            ? 'The report is built once a day. Choose “Check again” to build it now.'
            : 'Every public page has a meta description and an image for sharing, and no meta text is too long.'
        }
      />
    </div>
  );
}
