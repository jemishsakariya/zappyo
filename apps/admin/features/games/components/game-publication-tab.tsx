'use client';

import { useQueryClient } from '@tanstack/react-query';
import { PublishCheckSchema, type AdminGame, type PublishRequirementKey } from '@zappyo/validation';
import { useState, type JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { FormSection } from '@/components/form';
import { isApiError } from '@/services/api-error';

import {
  gameKeys,
  useFetchLatestGame,
  useGamePublication,
  usePublishCheck,
  type PublicationRequest,
} from '../api/games.queries';
import { ACTION_DONE, statusLine, whenText, type StatusAction } from '../lib/publication';

import { CopyAndBinActions } from './copy-and-bin-actions';
import { useGameEditor } from './game-editor-shell';
import { GameFeaturedSection } from './game-featured-section';
import { PublishChecklist } from './publish-checklist';
import { StatusActions } from './status-actions';

/*
 * `/games/[gameId]/publication` (P2-AD-21): the publish checklist (game-management-flow.md Step 6), and the
 * status actions with the emergency switch (Steps 7 and 12), featured and homepage placement (P3-AD-06),
 * duplicate and delete (P2-AD-22).
 */

const CHANGED_ELSEWHERE = 'This game was changed by someone else. The page has been refreshed.';
const NOT_READY =
  'Publishing was refused: the game is not ready. The lines marked below are missing.';

function doneMessage(action: StatusAction, saved: AdminGame): string {
  if (action === 'schedule' && saved.scheduledPublishAt !== null) {
    return `Publish scheduled for ${whenText(saved.scheduledPublishAt)}`;
  }
  return ACTION_DONE[action];
}

/** The checklist once the publish check is read, or its loading and error states. */
function ChecklistContent({
  game,
  refused,
}: {
  game: AdminGame;
  refused: readonly PublishRequirementKey[];
}): JSX.Element {
  const check = usePublishCheck(game.id);
  if (check.isPending) {
    return (
      <LoadingRegion label="Loading the checklist">
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  }
  if (check.isError) {
    return (
      <LoadErrorState
        subject="the checklist"
        error={check.error}
        onRetry={() => void check.refetch()}
      />
    );
  }
  return <PublishChecklist game={game} check={check.data} refused={refused} />;
}

export function GamePublicationTab(): JSX.Element {
  const { game, canEdit } = useGameEditor();
  const check = usePublishCheck(game.id);
  const publication = useGamePublication(game.id);
  const fetchLatestGame = useFetchLatestGame();
  const queryClient = useQueryClient();
  // The lines the API named when it last refused a publish, and what the tab says about a refusal.
  const [refused, setRefused] = useState<PublishRequirementKey[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  function reloadCheck(): void {
    void queryClient.invalidateQueries({ queryKey: gameKeys.publishCheck(game.id) });
  }

  /**
   * Runs an action. A refusal the page can explain closes the dialog and is said above the checklist: a
   * game that is not ready (`422`) marks the missing lines, and a game changed meanwhile (`409`) is read
   * again. Anything else stays in the dialog to try again.
   */
  async function run(action: StatusAction, request: PublicationRequest): Promise<void> {
    setNotice(null);
    try {
      const saved = await publication.mutateAsync(request);
      setRefused([]);
      toast.success(doneMessage(action, saved));
    } catch (error) {
      if (isApiError(error, 'GAME_NOT_READY')) {
        const sent = PublishCheckSchema.safeParse(error.details);
        if (sent.success) {
          queryClient.setQueryData(gameKeys.publishCheck(game.id), sent.data);
          setRefused(sent.data.missing);
        }
        reloadCheck();
        setNotice(NOT_READY);
        return;
      }
      if (isApiError(error, 'INVALID_STATE_TRANSITION')) {
        const latest = await fetchLatestGame(game.id).catch(() => null);
        reloadCheck();
        // A game disabled meanwhile: the API's own words say what to do.
        setNotice(latest?.isDisabled === true ? error.message : CHANGED_ELSEWHERE);
        return;
      }
      throw error;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <FormSection
        title="Publish checklist"
        description="Everything a game needs before it can go live. Publish stays off until every required line is done."
      >
        {notice === null ? null : (
          <p role="alert" className="text-body-sm font-medium text-danger">
            {notice}
          </p>
        )}
        <ChecklistContent game={game} refused={refused} />
      </FormSection>
      <FormSection title="Status" description={statusLine(game)}>
        {game.isDisabled ? (
          <p className="text-body-sm text-danger">
            Disabled: the game does not load for players, whatever its status, until it is enabled.
          </p>
        ) : null}
        <StatusActions game={game} isReady={check.data?.isReady === true} onRun={run} />
      </FormSection>
      <GameFeaturedSection game={game} canEdit={canEdit} />
      <CopyAndBinActions game={game} />
    </div>
  );
}
