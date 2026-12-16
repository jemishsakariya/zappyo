import { formatDate } from '@zappyo/utilities';
import type { SeoReportItem } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import type { DataTableColumn } from '@/components/data-table';

import {
  ENTITY_TYPE_LABELS,
  LINK_SOURCE_TYPE_LABELS,
  brokenLinkReasonText,
  editorLinkOf,
  linkFieldText,
  linkSourceEditorOf,
  metadataProblemText,
} from '../lib/seo-reports';

/** How a row names its item: "(deleted)" once the item is gone. */
export function reportItemName(row: SeoReportItem): string {
  return row.name ?? '(deleted)';
}

/** The item's name, linked to where the problem is fixed when there is such a place. */
function ItemName({ row, href }: { row: SeoReportItem; href: string | null }): JSX.Element {
  if (href === null) {
    return <span className="font-semibold text-ink">{reportItemName(row)}</span>;
  }
  return (
    <Link href={href} className="font-semibold text-ink no-underline hover:underline">
      {reportItemName(row)}
    </Link>
  );
}

/** The day a row was found, shared by both reports. */
function checkedColumn(): DataTableColumn<SeoReportItem> {
  return {
    id: 'checkedAt',
    header: 'Found',
    hideBelow: 'lg',
    widthClass: 'w-40',
    cell: (row) => (
      <time dateTime={row.checkedAt}>{formatDate(row.checkedAt, { locale: 'en-GB' })}</time>
    ),
  };
}

/** The missing-metadata report's columns (P4-AD-06). */
export function missingMetadataColumns(): DataTableColumn<SeoReportItem>[] {
  return [
    {
      id: 'name',
      header: 'Item',
      card: 'title',
      cell: (row) => <ItemName row={row} href={editorLinkOf(row)} />,
    },
    {
      id: 'entityType',
      header: 'Type',
      widthClass: 'w-36',
      cell: (row) => ENTITY_TYPE_LABELS[row.entityType],
    },
    {
      id: 'problem',
      header: 'Problem',
      cell: (row) => metadataProblemText(row.field, row.problem),
    },
    checkedColumn(),
  ];
}

/** The broken-links report's columns (P4-AD-07). */
export function brokenLinkColumns(): DataTableColumn<SeoReportItem>[] {
  return [
    {
      id: 'name',
      header: 'Found in',
      card: 'title',
      cell: (row) => (
        <div className="flex flex-col">
          <ItemName row={row} href={linkSourceEditorOf(row)} />
          <span className="text-meta text-mute">
            {LINK_SOURCE_TYPE_LABELS[row.entityType]} · {linkFieldText(row.field)}
          </span>
        </div>
      ),
    },
    {
      id: 'linkPath',
      header: 'Broken link',
      cell: (row) => <code className="break-all">{row.linkPath ?? '—'}</code>,
    },
    {
      id: 'problem',
      header: 'Reason',
      widthClass: 'w-40',
      cell: (row) => brokenLinkReasonText(row.problem),
    },
    checkedColumn(),
  ];
}
