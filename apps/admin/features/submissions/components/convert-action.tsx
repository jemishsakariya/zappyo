'use client';

import type { AdminSubmission } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';
import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { useConvertSubmission, useReloadSubmission } from '../api/submissions.queries';
import { conversionCopiesOf } from '../lib/submission-review';

/*
 * Convert to draft game (P6-AD-05; decision 0028 sections 5 and 9): for an `APPROVED` submission and an
 * admin with `submissions.review` and `games.create`. The confirm lists what is copied; the new game is a
 * `DRAFT` and nothing is published. Afterwards the game's editor opens, with a banner that links back.
 */

export function ConvertAction({
  submission,
}: {
  submission: Pick<
    AdminSubmission,
    'id' | 'gameTitle' | 'gameType' | 'files' | 'thirdPartySdkDetails'
  >;
}): JSX.Element {
  const convert = useConvertSubmission(submission.id);
  const reload = useReloadSubmission(submission.id);
  const router = useRouter();
  const copies = conversionCopiesOf(submission);

  return (
    <ConfirmDialog
      title={`Make a draft game from “${submission.gameTitle}”?`}
      description="A new game is created as a draft. It is not published: an editor checks it and publishes it later."
      confirmLabel="Convert to draft game"
      trigger={
        <Button type="button" variant="accent" size="md">
          Convert to draft game
        </Button>
      }
      onConfirm={async () => {
        try {
          const converted = await convert.mutateAsync();
          toast.success('Draft game created. It is not published.');
          router.push(routes.game(converted.gameId));
        } catch (error) {
          if (isApiError(error, 'SUBMISSION_STATUS_CHANGED')) {
            // Converted already, or no longer approved: the screen shows where it stands now.
            await reload();
          }
          throw error;
        }
      }}
    >
      <div className="flex flex-col gap-2 text-body-sm">
        <p className="font-semibold text-ink">What is copied</p>
        <ul aria-label="What is copied" className="flex list-disc flex-col gap-1 pl-5 text-ink">
          {copies.map((copy) => (
            <li key={copy}>{copy}</li>
          ))}
        </ul>
      </div>
    </ConfirmDialog>
  );
}
