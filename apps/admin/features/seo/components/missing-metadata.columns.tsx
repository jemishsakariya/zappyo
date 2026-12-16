import { formatDate } from '@zappyo/utilities';
import type { SeoReportItem } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import type { DataTableColumn } from '@/components/data-table';

import { ENTITY_TYPE_LABELS, editorLinkOf, metadataProblemText } from '../lib/seo-reports';

/** The item's name, linked to the editor where it is fixed; "(deleted)" once the item is gone. */
export function ReportItemName({ row }: { row: SeoReportItem }): JSX.Element {
  const href = editorLinkOf(row);
  const name = row.name ?? '(deleted)';
  if (href === null) {
    return <span className="font-semibold text-ink">{name}</span>;
  }
  return (
    <Link href={href} className="font-semibold text-ink no-underline hover:underline">
      {name}
    </Link>
  );
}

/** The day a row was found, shared by both reports. */
export function checkedColumn(): DataTableColumn<SeoReportItem> {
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
      cell: (row) => <ReportItemName row={row} />,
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
