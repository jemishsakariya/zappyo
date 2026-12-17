'use client';

import type { AdminGame } from '@zappyo/validation';
import { Inbox, Lock, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, use, useMemo, type JSX, type ReactNode } from 'react';

import { Button, cn } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { toast } from '@/components/feedback/toast-store';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PageHeader } from '@/components/layout/page-header';
import { ViewOnSiteLink } from '@/components/layout/view-on-site-link';
import { usePanelConfig } from '@/components/providers/panel-config';
import { useAdminSession } from '@/components/providers/session-provider';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { isBuildPreviewPath, publicSite, routes, type GameEditorTab } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { useGame, usePublishCheck, useRestoreGame } from '../api/games.queries';
import {
  EDITOR_TABS,
  firstTab,
  isPageInsideTab,
  shownTabs,
  tabEditRule,
  tabOfPath,
  tabsMissingData,
} from '../lib/editor-tabs';
import { BIN_TOASTS, RESTORE_FAILED } from '../lib/game-bin';

/** What every tab of the editor gets from the shell. */
export type GameEditorValue = {
  readonly game: AdminGame;
  /**
   * False without the open tab's right to change it (`games.edit`; the SEO tab also `seo.manage`, the
   * Advertising tab also `ads.manage`), and for a game in the bin: the tab shows its data and saves nothing.
   */
  readonly canEdit: boolean;
};

const GameEditorContext = createContext<GameEditorValue | null>(null);

/** The game the editor shows, for a tab inside `GameEditorShell`. */
export function useGameEditor(): GameEditorValue {
  const value = use(GameEditorContext);
  if (value === null) {
    throw new Error('A game editor tab must be inside GameEditorShell.');
  }
  return value;
}

const DEFAULT_READ_ONLY_REASON =
  'You can look at this game but not change it: that needs the Edit games permission.';

/** The tabs another permission may change too say so (`tabEditRule`). */
const READ_ONLY_REASONS: Partial<Record<GameEditorTab, string>> = {
  seo: 'You can look at this game’s SEO fields but not change them: that needs the Edit games or the SEO permission.',
  advertising:
    'You can look at this game’s ads but not change them: that needs the Edit games or the advertising permission.',
};

/** Why the open tab saves nothing, or `null` when it can. */
function readOnlyReason(
  game: AdminGame,
  mayEdit: boolean,
  tab: GameEditorTab | null,
): string | null {
  if (game.deletedAt !== null) {
    return 'This game is in the bin, so it cannot be changed. Restore it first.';
  }
  if (!mayEdit) {
    return READ_ONLY_REASONS[tab ?? 'basic'] ?? DEFAULT_READ_ONLY_REASON;
  }
  return null;
}

/** Restore, on the notice of a game in the bin, for an admin with `games.delete`. */
function RestoreButton({ game }: { game: AdminGame }): JSX.Element {
  const restore = useRestoreGame();
  async function run(): Promise<void> {
    try {
      await restore.mutateAsync(game.id);
      toast.success(BIN_TOASTS.restored(game.title));
    } catch (error) {
      toast.error(error, RESTORE_FAILED);
    }
  }
  return (
    <Button
      variant="soft"
      size="sm"
      className="ml-auto"
      disabled={restore.isPending}
      onClick={() => void run()}
    >
      <RotateCcw aria-hidden="true" />
      Restore
    </Button>
  );
}

/** The tab bar: one link per tab, the open one marked, a dot on tabs that miss what publishing needs. */
function EditorTabBar({ game }: { game: AdminGame }): JSX.Element {
  const pathname = usePathname();
  const current = tabOfPath(pathname);
  // On a page inside a tab (a build's details) the tab is still marked, but it is not this page.
  const currentMark = isPageInsideTab(pathname) ? 'true' : 'page';
  const check = usePublishCheck(game.id);
  const granted = useAdminSession().permissions;
  // Without the checklist (still loading or failed) the tabs show no dot rather than a wrong one.
  const flagged =
    check.data === undefined
      ? new Set<GameEditorTab>()
      : tabsMissingData(check.data.missing, game.integrationMethod);

  return (
    <nav aria-label="Game sections" className="border-b border-line">
      <ul className="-mb-px flex flex-wrap gap-1">
        {shownTabs(granted).map(({ tab, label }) => {
          const isCurrent = tab === current;
          const isFlagged = flagged.has(tab);
          return (
            <li key={tab}>
              <Link
                href={routes.gameTab(game.id, tab)}
                aria-current={isCurrent ? currentMark : undefined}
                // The dot is drawn only; the name says it (and starts with the visible words).
                aria-label={isFlagged ? `${label} (missing required information)` : undefined}
                className={cn(
                  'inline-flex h-10 items-center gap-2 border-b-2 px-3 text-body-sm font-medium',
                  isCurrent
                    ? 'border-acc text-ink'
                    : 'border-transparent text-mute hover:border-line hover:text-ink',
                )}
              >
                {label}
                {isFlagged ? (
                  <span
                    aria-hidden="true"
                    data-testid={`missing-dot-${tab}`}
                    className="size-2 rounded-full bg-warning"
                  />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * The banner of a game made from a developer submission (P6-AD-05, decision 0028 section 9): it says the
 * game is not published until someone publishes it, that an editor finishes it when the admin may not
 * edit games (the Submission Reviewer), and links back to the submission for whoever may read it.
 */
function SubmissionOrigin({
  game,
  mayEdit,
}: {
  game: AdminGame;
  mayEdit: boolean;
}): JSX.Element | null {
  const mayReadSubmissions = useCan('submissions.view');
  const { sourceSubmissionId } = game;
  if (sourceSubmissionId === null) {
    return null;
  }
  const isLive = game.status === 'PUBLISHED';
  return (
    <p
      role="note"
      className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm"
    >
      <Inbox aria-hidden="true" className="size-4 shrink-0 text-mute" />
      <span>
        {isLive
          ? 'Created from a developer submission.'
          : 'Created from a submission — not published.'}
        {!isLive && !mayEdit
          ? ' An editor with the permission to edit games finishes and publishes it.'
          : ''}
      </span>
      {mayReadSubmissions ? (
        <Link href={routes.submission(sourceSubmissionId)} className="font-semibold">
          Open the submission
        </Link>
      ) : null}
    </p>
  );
}

/** "Games / Car Racing / Builds" in the top bar. */
/** The breadcrumb of a page inside a tab; only the Builds tab has them (a build's details, its preview). */
function insideTabLabel(pathname: string): string {
  return isBuildPreviewPath(pathname) ? 'Preview' : 'Build details';
}

function EditorBreadcrumbs({
  game,
  tab,
  insideTab,
}: {
  game: AdminGame;
  tab: GameEditorTab | null;
  /** On a page inside the tab, its label; the tab's crumb then links back to the tab. */
  insideTab: string | null;
}): JSX.Element {
  const label = EDITOR_TABS.find((spec) => spec.tab === tab)?.label;
  const items = useMemo(() => {
    const gameCrumb = { label: game.title, href: routes.gameTab(game.id, firstTab()) };
    if (label === undefined || tab === null) {
      return [{ label: game.title }];
    }
    if (insideTab !== null) {
      return [gameCrumb, { label, href: routes.gameTab(game.id, tab) }, { label: insideTab }];
    }
    return [gameCrumb, { label }];
  }, [game.id, game.title, label, tab, insideTab]);
  return <PageBreadcrumbs items={items} />;
}

/** The header: title, address, status, and "View on site" once the game is live. */
function EditorHeader({ game }: { game: AdminGame }): JSX.Element {
  const { webOrigin } = usePanelConfig();
  return (
    <PageHeader
      title={game.title}
      description={`/games/${game.slug}`}
      status={
        <>
          <StatusBadge kind="game" status={game.status} />
          {game.isDisabled ? <span className="text-meta text-danger">Disabled</span> : null}
        </>
      }
      actions={
        game.status === 'PUBLISHED' && game.deletedAt === null ? (
          <ViewOnSiteLink href={publicSite.game(webOrigin, game.slug)} />
        ) : undefined
      }
    />
  );
}

/**
 * `/games/[gameId]/…`: the game editor around its tabs (kyp/adminpanel/ui-ux.md section 5). Each tab is its
 * own route and its own form; a tab's form asks before a tab switch drops its changes (`AppForm`'s guard).
 */
export function GameEditorShell({
  gameId,
  children,
}: {
  gameId: string;
  children: ReactNode;
}): JSX.Element {
  const query = useGame(gameId);
  const pathname = usePathname();
  const tab = tabOfPath(pathname);
  // Each tab has its own right to change it: the SEO tab also opens to an SEO Manager.
  const mayEdit = useCan(tabEditRule(tab));
  const mayRestore = useCan('games.delete');
  const value = useMemo(
    () =>
      query.data === undefined
        ? null
        : { game: query.data, canEdit: readOnlyReason(query.data, mayEdit, tab) === null },
    [query.data, mayEdit, tab],
  );

  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the game">
        <PageHeaderSkeleton />
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  }
  if (query.isError || value === null) {
    // A malformed id in the address is refused as invalid: for the admin it is the same missing page.
    if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
      return (
        <PageHeader
          title="This game does not exist"
          description="It may have been deleted for good. Go back to the games."
        />
      );
    }
    return (
      <LoadErrorState
        subject="this game"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }

  const { game } = value;
  const reason = readOnlyReason(game, mayEdit, tab);
  return (
    <div className="flex flex-col gap-6">
      <EditorBreadcrumbs
        game={game}
        tab={tab}
        insideTab={isPageInsideTab(pathname) ? insideTabLabel(pathname) : null}
      />
      <EditorHeader game={game} />
      <SubmissionOrigin game={game} mayEdit={mayEdit} />
      {reason === null ? null : (
        <p className="flex items-center gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm">
          <Lock aria-hidden="true" className="size-4 shrink-0 text-mute" />
          <span>{reason}</span>
          {game.deletedAt !== null && mayRestore ? <RestoreButton game={game} /> : null}
        </p>
      )}
      <EditorTabBar game={game} />
      <GameEditorContext value={value}>{children}</GameEditorContext>
    </div>
  );
}
