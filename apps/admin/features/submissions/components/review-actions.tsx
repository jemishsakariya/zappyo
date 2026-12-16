'use client';

import type { AdminSubmission, SubmissionStatus } from '@zappyo/validation';
import type { JSX } from 'react';

import { useCan } from '@/hooks/use-can';

import { reviewActionsFor } from '../lib/submission-review';

import { ConvertAction } from './convert-action';
import { DecisionDialog } from './decision-dialog';

/*
 * The review actions (P6-AD-04, P6-AD-05): only for an admin with `submissions.review`, and only the moves
 * the shared transition table allows from the submission's status (decision 0028 section 1). Convert also
 * needs `games.create`.
 */

/** What happens next, in words, for each status. */
const NEXT_STEP: Readonly<Record<SubmissionStatus, string>> = {
  PENDING_EMAIL_VERIFICATION: 'Waiting for the developer to confirm their email address.',
  AWAITING_FILES: 'Waiting for the developer to finish uploading their files.',
  SCANNING: 'The files are being scanned. You can decide once the scan has finished.',
  PENDING_REVIEW: 'Read the details, preview the game, then decide.',
  CHANGES_REQUESTED:
    'Waiting for the developer’s new files. You can still reject the submission meanwhile.',
  APPROVED: 'Approved. Convert it to a draft game so an editor can finish and publish it.',
  REJECTED: 'This submission is rejected. Nothing more can be done with it.',
  EXPIRED: 'This submission expired before the developer finished. Nothing more can be done.',
  CONVERTED_TO_DRAFT: 'This submission is now a draft game. Nothing more can be done with it.',
};

export function ReviewActions({
  submission,
}: {
  submission: Pick<
    AdminSubmission,
    'id' | 'gameTitle' | 'status' | 'gameType' | 'files' | 'thirdPartySdkDetails'
  >;
}): JSX.Element | null {
  const canReview = useCan('submissions.review');
  const canCreateGames = useCan('games.create');
  if (!canReview) {
    return null;
  }
  const offer = reviewActionsFor(submission.status, { canReview, canCreateGames });
  const cannotConvert = submission.status === 'APPROVED' && !canCreateGames;
  return (
    <section
      aria-labelledby="submission-decision"
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <h2 id="submission-decision" className="text-title-small">
        Decision
      </h2>
      <p className="text-body-sm text-mute">
        {cannotConvert
          ? 'Approved. Converting it to a draft game needs the permission to create games.'
          : NEXT_STEP[submission.status]}
      </p>
      {offer.decisions.length === 0 && !offer.canConvert ? null : (
        <div className="flex flex-wrap gap-2">
          {offer.decisions.map((kind) => (
            <DecisionDialog key={kind} submission={submission} kind={kind} />
          ))}
          {offer.canConvert ? <ConvertAction submission={submission} /> : null}
        </div>
      )}
    </section>
  );
}
