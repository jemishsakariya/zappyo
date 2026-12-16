'use client';

import type { AdminGameReport } from '@zappyo/validation';
import { ExternalLink, Pencil } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { DrawerSection, FactList, InboxDrawer, InboxTriage, VisitorText } from '@/components/inbox';
import { useAdminSession } from '@/components/providers/session-provider';
import { usePanelConfig } from '@/components/providers/panel-config';
import { StatusBadge } from '@/components/status-badge';
import { can } from '@/lib/permissions';
import { publicSite, routes } from '@/lib/routes';

import {
  useFetchLatestGameReport,
  useGameReport,
  useUpdateGameReport,
} from '../api/game-reports.queries';
import { GAME_REPORT_REASON_LABELS, similarText } from '../lib/game-reports-inbox';

import { DisabledMarker, receivedText } from './game-reports.columns';
import { HideGameAction } from './hide-game-action';

/** The reported game: its status, its editor and public page, and Hide game for `games.publish`. */
function GameSection({ report }: { report: AdminGameReport }): JSX.Element {
  const { webOrigin } = usePanelConfig();
  const { permissions } = useAdminSession();
  const { game } = report;
  const isPublic = game.status === 'PUBLISHED' && !game.isDisabled;
  return (
    <DrawerSection title="Game">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-ink">{game.title}</span>
        <StatusBadge kind="game" status={game.status} />
        {game.isDisabled ? <DisabledMarker /> : null}
      </div>
      <p className="text-body-sm text-mute">
        {similarText(report.similarOpenCount)} for this game.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="soft" size="sm">
          <Link href={routes.game(game.id)}>
            <Pencil aria-hidden="true" />
            Open the game editor
          </Link>
        </Button>
        {isPublic ? (
          <Button asChild variant="soft" size="sm">
            <a
              href={publicSite.game(webOrigin, game.slug)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink aria-hidden="true" />
              Public page
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Button>
        ) : null}
      </div>
      {can(permissions, 'games.publish') ? <HideGameAction report={report} /> : null}
    </DrawerSection>
  );
}

/** What the visitor sent: the reason, the text and where they were. All of it shown as text. */
function ReportSection({ report }: { report: AdminGameReport }): JSX.Element {
  return (
    <DrawerSection title="Report">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge kind="inbox" status={report.status} />
        <StatusBadge kind="priority" status={report.priority} />
      </div>
      <FactList
        facts={[
          ['Reason', GAME_REPORT_REASON_LABELS[report.reason]],
          [
            'Received',
            <time key="received" dateTime={report.createdAt}>
              {receivedText(report.createdAt)}
            </time>,
          ],
          ['Reporter email', report.reporterEmail ?? 'Not given'],
          ['Page', report.pageUrl ?? 'Not known'],
          ['Window size', report.viewport ?? 'Not known'],
          ['Build', report.buildId ?? 'Not known'],
          ['Browser', report.userAgent ?? 'Not known'],
          ['Resolved by', report.resolvedBy?.displayName ?? 'Nobody yet'],
        ]}
      />
      <VisitorText text={report.message} emptyText="The player wrote nothing more." />
    </DrawerSection>
  );
}

/**
 * The drawer of one game report (P6-AD-07): the game with its links and Hide game, the report, its status,
 * priority and resolution, the internal notes and the history. `reportId` comes from `?open=`.
 */
export function GameReportDrawer({
  reportId,
  onClose,
}: {
  reportId: string | null;
  onClose: () => void;
}): JSX.Element {
  const query = useGameReport(reportId);
  const update = useUpdateGameReport();
  const fetchLatest = useFetchLatestGameReport();

  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label="Loading the report">
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  } else if (query.isError) {
    body = (
      <LoadErrorState
        subject="the report"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    const report = query.data;
    body = (
      <div className="flex flex-col gap-4">
        <GameSection report={report} />
        <ReportSection report={report} />
        <InboxTriage
          key={report.id}
          item={report}
          noun="report"
          onUpdate={(changes) => update.mutateAsync({ reportId: report.id, body: changes })}
          onReloadLatest={() => fetchLatest(report.id)}
        />
      </div>
    );
  }

  const title = query.data === undefined ? 'Report' : `Report about “${query.data.game.title}”`;
  return (
    <InboxDrawer open={reportId !== null} title={title} onClose={onClose}>
      {body}
    </InboxDrawer>
  );
}
