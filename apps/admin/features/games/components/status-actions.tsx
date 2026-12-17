'use client';

import type { AdminGame } from '@zappyo/validation';
import { useId, useRef, useState, type JSX } from 'react';

import { Button, Field, Textarea } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { ScheduleDialog } from '@/components/feedback/schedule-dialog';
import { useCan } from '@/hooks/use-can';
import { useFocusKeptIn } from '@/hooks/use-focus-kept-in';

import type { PublicationRequest } from '../api/games.queries';
import {
  ACTION_LABELS,
  actionConfirm,
  goLiveBlockedReason,
  needsReadyGame,
  offeredActions,
  type StatusAction,
} from '../lib/publication';

const REASON_LIMIT = 500;

/** Disable and Enable: the reason goes to the audit log, so it is asked for. */
function SwitchDialog({
  game,
  turnOff,
  onRun,
}: {
  game: AdminGame;
  turnOff: boolean;
  onRun: (reason: string) => Promise<void>;
}): JSX.Element {
  const id = useId();
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();
  return (
    <ConfirmDialog
      title={turnOff ? `Disable '${game.title}' now?` : `Enable '${game.title}' again?`}
      description={
        turnOff
          ? 'The emergency switch: the game stops loading for players at once, wherever it is shown, until it is enabled again. Its status does not change.'
          : 'Players can load the game again where its status allows it.'
      }
      confirmLabel={turnOff ? 'Disable game' : 'Enable game'}
      tone={turnOff ? 'danger' : 'default'}
      trigger={
        <Button variant={turnOff ? 'danger' : 'soft'}>
          {ACTION_LABELS[turnOff ? 'disable' : 'enable']}
        </Button>
      }
      confirmDisabled={trimmed === '' || trimmed.length > REASON_LIMIT}
      onOpenChange={(open) => {
        if (open) {
          setReason('');
        }
      }}
      onConfirm={() => onRun(trimmed)}
    >
      <Field htmlFor={id} label="Reason (required)">
        <Textarea
          id={id}
          rows={3}
          value={reason}
          maxLength={REASON_LIMIT}
          aria-required={true}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        <p className="text-meta text-mute">Saved in the audit log. At most 500 characters.</p>
      </Field>
    </ConfirmDialog>
  );
}

/**
 * The status actions of the Publication tab (game-management-flow.md Steps 7 and 12): only those the
 * game's status allows and the admin may take, each with its confirm. Publish and Schedule stay off until
 * every required line is met and the game is enabled; the reason is shown under them.
 */
export function StatusActions({
  game,
  isReady,
  onRun,
}: {
  game: AdminGame;
  /** Every required line of the checklist is met. */
  isReady: boolean;
  /** Sends the request; the caller shows the result. */
  onRun: (action: StatusAction, request: PublicationRequest) => Promise<void>;
}): JSX.Element {
  const mayEdit = useCan('games.edit');
  const mayPublish = useCan('games.publish');
  const reasonId = useId();
  const actions = offeredActions(game, (permission) =>
    permission === 'games.edit' ? mayEdit : mayPublish,
  );
  // Publish turns into Hide and Unpublish: focus moves to them, not to the page.
  const group = useRef<HTMLDivElement>(null);
  useFocusKeptIn(group, actions.join(' '));
  if (actions.length === 0) {
    return (
      <p className="text-body-sm text-mute">
        {game.deletedAt === null
          ? 'Changing the status needs the Publish games permission.'
          : 'This game is in the bin, so its status cannot change. Restore it first.'}
      </p>
    );
  }
  const blocked = goLiveBlockedReason(isReady, game.isDisabled);

  function button(action: StatusAction): JSX.Element {
    const isBlocked = needsReadyGame(action) && blocked !== null;
    return (
      <Button
        variant={action === 'publish' ? 'solid' : 'soft'}
        disabled={isBlocked}
        aria-describedby={isBlocked ? reasonId : undefined}
      >
        {ACTION_LABELS[action]}
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div ref={group} role="group" aria-label="Status actions" className="flex flex-wrap gap-2">
        {actions.map((action) => {
          switch (action) {
            case 'schedule':
              return (
                <ScheduleDialog
                  key={action}
                  itemTitle={game.title}
                  scheduledAt={game.scheduledPublishAt}
                  trigger={button(action)}
                  onSchedule={(publishAt) => onRun(action, { action, publishAt })}
                />
              );
            case 'disable':
            case 'enable':
              return (
                <SwitchDialog
                  key={action}
                  game={game}
                  turnOff={action === 'disable'}
                  onRun={(reason) => onRun(action, { action, reason })}
                />
              );
            default: {
              const confirm = actionConfirm(action, game.title);
              return (
                <ConfirmDialog
                  key={action}
                  {...confirm}
                  trigger={button(action)}
                  onConfirm={() => onRun(action, { action })}
                />
              );
            }
          }
        })}
      </div>
      {blocked !== null && actions.some(needsReadyGame) ? (
        <p id={reasonId} className="text-body-sm text-mute">
          {blocked}
        </p>
      ) : null}
    </div>
  );
}
