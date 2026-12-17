'use client';

import { Flag } from 'lucide-react';
import { useMemo, useRef, type JSX } from 'react';

import { DataTable } from '@/components/data-table';
import { INBOX_PRIORITY_FILTER, INBOX_STATUS_FILTER } from '@/components/inbox';
import { PageHeader } from '@/components/layout/page-header';
import { useOpenItem } from '@/hooks/use-open-item';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useGameReports } from '../api/game-reports.queries';
import {
  GAME_REPORT_REASON_LABELS,
  GameReportsInboxQuerySchema,
  REASON_FILTER,
  gameReportsListQuery,
} from '../lib/game-reports-inbox';

import { gameReportColumns } from './game-reports.columns';
import { GameReportDrawer } from './game-report-drawer';

/**
 * `/inbox/game-reports` (P6-AD-07; kyp/adminpanel/screens.md, Inbox): what players report about a game,
 * open ones first by default, with how many open reports each game has. A report opens in a drawer named
 * in the URL (`?open={id}`), where the game can be hidden at once.
 */
export function GameReportsInboxScreen(): JSX.Element {
  const state = useUrlTableState(GameReportsInboxQuerySchema);
  const query = useGameReports(gameReportsListQuery(state.params));
  const { openId, open, close } = useOpenItem();
  const heading = useRef<HTMLHeadingElement>(null);
  const columns = useMemo(() => gameReportColumns(open), [open]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Game reports"
        headingRef={heading}
        description="Problems players report about a game. Open one to see what they sent, set its status and priority, or hide the game in an emergency."
      />
      <DataTable
        label="Game reports"
        subject="the game reports"
        columns={columns}
        query={query}
        state={state}
        getRowId={(report) => report.id}
        getRowLabel={(report) =>
          `${report.game.title}, ${GAME_REPORT_REASON_LABELS[report.reason]}`
        }
        filters={[INBOX_STATUS_FILTER, INBOX_PRIORITY_FILTER, REASON_FILTER]}
        fallbackFocusTo={heading}
        emptyIcon={<Flag />}
        emptyTitle="No open reports"
        emptyHint="Reports players send from a game’s page appear here until they are resolved or dismissed."
      />
      <GameReportDrawer reportId={openId} onClose={close} />
    </div>
  );
}
