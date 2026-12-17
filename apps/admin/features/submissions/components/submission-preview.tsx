'use client';

import type { FrameHosting } from '@zappyo/game-adapters';
import { formatDate } from '@zappyo/utilities';
import type { AdminSubmission } from '@zappyo/validation';
import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion, PreviewSkeleton } from '@/components/feedback/skeletons';
import { PageHeader } from '@/components/layout/page-header';
import { GamePreviewFrame } from '@/features/game-builds';
import { useFullPageLoad } from '@/hooks/use-full-page-load';
import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { submissionImageUrl } from '../api/submissions.api';
import { useSubmission, useSubmissionPreviewAddress } from '../api/submissions.queries';
import { toSubmissionPreviewGame } from '../lib/submission-preview';
import { previewProblemOf } from '../lib/submission-review';

/*
 * `/submissions/[submissionId]/preview` (P6-AD-03; decision 0028 sections 5 and 9): the submitted game,
 * played in the shared player from a short-lived private address on the game domain, like a build's
 * preview (P2-AD-19, kyp/adminpanel/security.md section 8). This page and the build preview are the only
 * pages whose security policy may frame the game hosts (`isPreviewPath`), so it must be loaded in full
 * (AD-0011): `useFullPageLoad` loads it again when it was reached by a client-side route change.
 */

function Notice({ children }: { children: ReactNode }): JSX.Element {
  return (
    <p role="status" className="text-body-sm text-mute">
      {children}
    </p>
  );
}

function timeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

function iconUrlOf(submission: AdminSubmission): string | null {
  const icon = submission.files.find((file) => file.role === 'ICON' && file.hasImagePreview);
  return icon === undefined ? null : submissionImageUrl(submission.id, icon.id);
}

function PreviewBody({
  submission,
  hosting,
}: {
  submission: AdminSubmission;
  hosting: FrameHosting;
}): JSX.Element {
  const isFullLoad = useFullPageLoad();
  const problem = previewProblemOf(submission);
  const address = useSubmissionPreviewAddress(submission.id, problem === null);
  if (problem !== null) {
    return <Notice>{problem}</Notice>;
  }
  if (address.data === undefined) {
    return address.isError ? (
      <LoadErrorState
        subject="the preview address"
        error={address.error}
        onRetry={() => void address.refetch()}
      />
    ) : (
      <Notice>Getting a private address…</Notice>
    );
  }
  if (!isFullLoad) {
    return <Notice>Opening the preview…</Notice>;
  }
  const game = toSubmissionPreviewGame(
    submission,
    address.data.url,
    hosting,
    iconUrlOf(submission),
  );
  if (game === null) {
    return (
      <p role="alert" className="text-body-sm text-danger">
        The preview address does not belong to the game domain this panel uses, so it was not
        opened.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {address.isError ? (
        <p role="alert" className="text-body-sm text-danger">
          The private address could not be renewed. The game keeps running until{' '}
          {timeText(address.data.expiresAt)}; reload the page to get a new address.
        </p>
      ) : null}
      <GamePreviewFrame game={game} hosting={hosting} previewSource={address.data.url} />
    </div>
  );
}

export function SubmissionPreview({
  submissionId,
  hosting,
}: {
  submissionId: string;
  /** Where hosted games live, from the server's configuration; `siteOrigin` is the panel's own. */
  hosting: FrameHosting;
}): JSX.Element {
  const query = useSubmission(submissionId);

  function body(): JSX.Element {
    if (query.isPending) {
      return (
        <LoadingRegion label="Loading the submission">
          <PreviewSkeleton />
        </LoadingRegion>
      );
    }
    if (query.isError) {
      if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
        return <Notice>This submission does not exist.</Notice>;
      }
      return (
        <LoadErrorState
          subject="this submission"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      );
    }
    return <PreviewBody submission={query.data} hosting={hosting} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={query.data === undefined ? 'Preview' : `Preview of “${query.data.gameTitle}”`}
        status={
          <span className="inline-flex h-6 items-center rounded-pill bg-warning px-2.5 text-meta font-semibold text-bg">
            Private preview
          </span>
        }
      />
      <Link
        href={routes.submission(submissionId)}
        className="text-body-sm text-acc underline underline-offset-2"
      >
        Back to the submission
      </Link>
      <p
        role="note"
        className="flex items-start gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm"
      >
        <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
        <span>
          This game was sent by a developer and has not been checked by people: treat it as
          untrusted. It runs on its own address in a locked-down frame with ads off and cannot reach
          the admin panel. Its private address changes every 15 minutes.
        </span>
      </p>
      <section aria-labelledby="submission-preview-game" className="flex flex-col gap-3">
        <h2 id="submission-preview-game" className="text-title-small text-ink">
          The submitted game
        </h2>
        {body()}
      </section>
    </div>
  );
}
