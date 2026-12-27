import { formatDate } from '@zappyo/utilities';
import type { AdminGameReportListItem } from '@zappyo/validation';
import type { JSX } from 'react';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';

import { GAME_REPORT_REASON_LABELS, similarText } from '../lib/game-reports-inbox';

/** "16 Dec 2026, 14:05", in the admin's own time zone. */
export function receivedText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

/** "Disabled" under a game's name: players cannot load it. */
export function DisabledMarker(): JSX.Element {
  return <span className="text-meta font-semibold text-danger">Disabled</span>;
}

/**
 * The game reports inbox's columns (P6-AD-07). The game opens the report's drawer: `onOpen` puts its id in
 * the URL. "Open for this game" counts the game's open reports, this one included, so several reports of
 * one game are seen together.
 */
export function gameReportColumns(
  onOpen: (reportId: string) => void,
): DataTableColumn<AdminGameReportListItem>[] {
  return [
    {
      id: 'game',
      header: 'Game',
      card: 'title',
      cell: (report) => (
        <div className="flex flex-col items-start">
          <button
            type="button"
            onClick={() => {
              onOpen(report.id);
            }}
            className="cursor-pointer text-start font-semibold break-words text-ink hover:underline"
          >
            {report.game.title}
          </button>
          {report.game.isDisabled ? <DisabledMarker /> : null}
        </div>
      ),
    },
    {
      id: 'reason',
      header: 'Reason',
      widthClass: 'w-48',
      cell: (report) => GAME_REPORT_REASON_LABELS[report.reason],
    },
    {
      id: 'status',
      header: 'Status',
      card: 'status',
      widthClass: 'w-36',
      cell: (report) => <StatusBadge kind="inbox" status={report.status} />,
    },
    {
      id: 'priority',
      header: 'Priority',
      sortField: 'priority',
      firstSort: 'desc',
      widthClass: 'w-28',
      cell: (report) => <StatusBadge kind="priority" status={report.priority} />,
    },
    {
      id: 'similar',
      header: 'Open for this game',
      align: 'end',
      widthClass: 'w-40',
      hideBelow: 'table-992',
      cell: (report) => (
        <span aria-label={similarText(report.similarOpenCount)}>{report.similarOpenCount}</span>
      ),
    },
    {
      id: 'createdAt',
      header: 'Received',
      sortField: 'createdAt',
      firstSort: 'desc',
      widthClass: 'w-44',
      hideBelow: 'table-864',
      cell: (report) => <time dateTime={report.createdAt}>{receivedText(report.createdAt)}</time>,
    },
  ];
}
