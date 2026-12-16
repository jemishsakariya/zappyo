'use client';

import type { AdminGameReport } from '@zappyo/validation';
import { EyeOff } from 'lucide-react';
import { useId, useState, type JSX } from 'react';

import { Button, Field, Textarea } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';
import { FormErrorBanner } from '@/components/form/form-error-banner';

import {
  useDisableReportedGame,
  useReloadGameReports,
  useUpdateGameReport,
} from '../api/game-reports.queries';
import { HIDE_REASON_LIMIT } from '../lib/game-reports-inbox';

/*
 * Hide game (P6-AD-07; decision 0028 section 9, BE-0028): for urgent cases such as copyright or
 * inappropriate content. Two calls: the game's emergency switch (`disable`) with the reason, then the
 * report is resolved with the same reason, which its history shows. If the second call fails the game is
 * still hidden, so the drawer offers to update the report again.
 */

/** The report's change once the game is hidden: resolved, the reason as the status change's note. */
export function hiddenReportBody(
  report: Pick<AdminGameReport, 'updatedAt'>,
  reason: string,
): { status: 'RESOLVED'; note: string; updatedAt: string } {
  return { status: 'RESOLVED', note: reason, updatedAt: report.updatedAt };
}

/**
 * The Hide game button with its confirm and required reason, for an admin with `games.publish`. Once the
 * game is disabled it says so instead; it stays in place through both calls, so a failed report update
 * can be tried again.
 */
export function HideGameAction({ report }: { report: AdminGameReport }): JSX.Element {
  const id = useId();
  const [reason, setReason] = useState('');
  const [unsavedReason, setUnsavedReason] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<unknown>(null);
  const disable = useDisableReportedGame();
  const update = useUpdateGameReport();
  const reload = useReloadGameReports();
  const trimmed = reason.trim();

  async function updateReport(hideReason: string): Promise<void> {
    try {
      await update.mutateAsync({
        reportId: report.id,
        body: hiddenReportBody(report, hideReason),
      });
      setUnsavedReason(null);
      setRetryError(null);
      toast.success(`“${report.game.title}” is hidden and the report is resolved.`);
    } catch (error) {
      setUnsavedReason(hideReason);
      setRetryError(error);
    }
  }

  if (unsavedReason !== null) {
    return (
      <div className="flex flex-col gap-2">
        <p role="status" className="text-body-sm text-ink">
          The game is hidden, but the report was not updated.
        </p>
        <FormErrorBanner error={retryError} />
        <Button
          type="button"
          variant="soft"
          size="sm"
          className="self-start"
          disabled={update.isPending}
          onClick={() => void updateReport(unsavedReason)}
        >
          Update the report again
        </Button>
      </div>
    );
  }

  if (report.game.isDisabled) {
    return (
      <p className="text-body-sm text-mute">
        This game is disabled: players cannot load it. Enable it again on its Publication tab.
      </p>
    );
  }

  return (
    <ConfirmDialog
      title={`Hide “${report.game.title}” now?`}
      description="The game stops loading for players at once, wherever it is shown, until someone enables it again on its Publication tab. This report is then resolved with the same reason."
      confirmLabel="Hide game"
      tone="danger"
      trigger={
        <Button type="button" variant="danger" size="sm" className="self-start">
          <EyeOff aria-hidden="true" />
          Hide game
        </Button>
      }
      confirmDisabled={trimmed === '' || trimmed.length > HIDE_REASON_LIMIT}
      onOpenChange={(open) => {
        if (open) {
          setReason('');
        }
      }}
      onConfirm={async () => {
        await disable.mutateAsync({ gameId: report.game.id, reason: trimmed });
        await updateReport(trimmed);
        await reload();
      }}
    >
      <Field htmlFor={id} label="Reason (required)">
        <Textarea
          id={id}
          rows={3}
          value={reason}
          maxLength={HIDE_REASON_LIMIT}
          aria-required={true}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        <p className="text-meta text-mute">
          Saved in the audit log and in the report’s history. At most 500 characters.
        </p>
      </Field>
    </ConfirmDialog>
  );
}
