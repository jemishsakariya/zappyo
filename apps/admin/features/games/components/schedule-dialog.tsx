'use client';

import { useId, useState, useSyncExternalStore, type JSX, type ReactElement } from 'react';

import { Field, Input } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { fromLocalInputValue, toLocalInputValue } from '@/components/form/form-helpers';

const noChange = (): (() => void) => () => undefined;

/** The admin's time zone, read in the browser only. */
function useTimeZone(): string {
  return useSyncExternalStore(
    noChange,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => '',
  );
}

/** Why the chosen time cannot be used, or `null` when it can. */
export function scheduleTimeProblem(publishAt: string | null, now: number): string | null {
  if (publishAt === null) {
    return 'Choose the date and time to publish.';
  }
  if (Date.parse(publishAt) <= now) {
    return 'Choose a time in the future.';
  }
  return null;
}

/**
 * Schedule (game-management-flow.md Step 7): a date and time in the admin's own time zone, shown with the
 * zone, sent as the ISO time the API takes. On a scheduled game it moves the time. The API checks the time
 * again ("Choose a time in the future.").
 */
export function ScheduleDialog({
  gameTitle,
  scheduledAt,
  trigger,
  onSchedule,
}: {
  gameTitle: string;
  /** The time already chosen, for a scheduled game. */
  scheduledAt: string | null;
  trigger: ReactElement;
  onSchedule: (publishAt: string) => Promise<void>;
}): JSX.Element {
  const id = useId();
  const hintId = useId();
  const problemId = useId();
  const timeZone = useTimeZone();
  const [publishAt, setPublishAt] = useState<string | null>(scheduledAt);
  const [problem, setProblem] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  function choose(local: string): void {
    const chosen = fromLocalInputValue(local);
    setPublishAt(chosen);
    setTouched(true);
    setProblem(scheduleTimeProblem(chosen, Date.now()));
  }

  return (
    <ConfirmDialog
      title={
        scheduledAt === null
          ? `Schedule '${gameTitle}'?`
          : `Change when '${gameTitle}' is published?`
      }
      description="It is published automatically at this time, if everything it needs is still in place. Until then it stays off the website."
      confirmLabel="Schedule"
      trigger={trigger}
      confirmDisabled={!touched || problem !== null || publishAt === null}
      onOpenChange={(open) => {
        if (open) {
          setPublishAt(scheduledAt);
          setProblem(null);
          setTouched(false);
        }
      }}
      onConfirm={async () => {
        if (publishAt !== null) {
          await onSchedule(publishAt);
        }
      }}
    >
      <Field htmlFor={id} label="Publish on">
        <Input
          id={id}
          type="datetime-local"
          value={toLocalInputValue(publishAt)}
          aria-describedby={problem === null ? hintId : `${hintId} ${problemId}`}
          aria-invalid={problem === null ? undefined : true}
          onChange={(event) => {
            choose(event.target.value);
          }}
        />
        <p id={hintId} className="text-meta text-mute">
          {timeZone === '' ? 'In your own time zone.' : `Your time zone: ${timeZone}.`}
        </p>
        {problem === null ? null : (
          <p id={problemId} className="text-meta text-danger">
            {problem}
          </p>
        )}
      </Field>
    </ConfirmDialog>
  );
}
