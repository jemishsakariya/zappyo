'use client';

import Link from 'next/link';
import { useEffect, useState, type JSX, type ReactNode } from 'react';

import type { PublicSubmissionStatus } from '@zappyo/validation';
import { Button } from '@zappyo/ui';

import { FormAlert } from '@/components/form-alert';
import { formatDate } from '@/features/catalog';
import { publicFormErrorMessage } from '@/lib/form-messages';
import { routes } from '@/lib/routes';
import { ApiError, ApiNotFoundError } from '@/services/api-errors';
import {
  getNewUploadToken,
  getSubmissionStatus,
  type SubmissionUploadAccess,
} from '@/services/submissions.service';

import { useAddressTokenRequest } from '../hooks/use-address-token-request';
import { formatFileSize, type FileLimits } from '../lib/file-checks';
import { FILE_ROLE_NAMES, SUBMISSION_STATUS_TEXTS } from '../lib/submission-labels';
import { SubmissionFiles } from './submission-files';

export type SubmissionStatusViewProps = {
  /** The file limits, for the upload area when changes are requested. */
  limits: FileLimits;
};

function Part({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      <h2 className="text-title-card">{title}</h2>
      {children}
    </section>
  );
}

/** A message the team wrote: plain text, with its line breaks. */
function TeamMessage({ children }: { children: string }): JSX.Element {
  return (
    <p className="rounded-md bg-surf2 px-4 py-3 text-body whitespace-pre-wrap break-words">
      {children}
    </p>
  );
}

type UploadAccess =
  | { kind: 'asking' }
  | { kind: 'ready'; access: SubmissionUploadAccess }
  | { kind: 'failed'; error: unknown };

/**
 * The upload area of a submission with changes requested: a fresh upload token from the status token
 * first (decision 0028 section 5), then the files and "Send for review".
 */
function NewFiles({
  token,
  submission,
  limits,
  onFinished,
}: {
  token: string;
  submission: PublicSubmissionStatus;
  limits: FileLimits;
  onFinished: () => void;
}): JSX.Element {
  const [upload, setUpload] = useState<UploadAccess>({ kind: 'asking' });

  useEffect(() => {
    let isCurrent = true;
    getNewUploadToken(token).then(
      ({ submissionId, uploadToken }) => {
        if (isCurrent) {
          setUpload({ kind: 'ready', access: { submissionId, uploadToken } });
        }
      },
      (error: unknown) => {
        if (isCurrent) {
          setUpload({ kind: 'failed', error });
        }
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [token]);

  if (upload.kind === 'asking') {
    return <FormAlert tone="info">Getting the upload ready…</FormAlert>;
  }
  if (upload.kind === 'failed') {
    const hasMoved =
      upload.error instanceof ApiError && upload.error.code === 'INVALID_STATE_TRANSITION';
    return (
      <div className="flex flex-col items-start gap-3">
        <FormAlert tone="error">
          {hasMoved
            ? 'This submission no longer takes files. Its status has changed.'
            : publicFormErrorMessage(upload.error)}
        </FormAlert>
        <Button type="button" size="md" onClick={onFinished}>
          Check the status again
        </Button>
      </div>
    );
  }
  return (
    <SubmissionFiles
      access={upload.access}
      gameType={submission.gameType}
      limits={limits}
      existingFiles={submission.files}
      headingLevel="h3"
      onFinished={onFinished}
    />
  );
}

function StatusDetails({
  token,
  submission,
  limits,
  onChanged,
}: {
  token: string;
  submission: PublicSubmissionStatus;
  limits: FileLimits;
  onChanged: () => void;
}): JSX.Element {
  const text = SUBMISSION_STATUS_TEXTS[submission.status];
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p className="text-body-sm text-mute">{submission.gameTitle}</p>
        <h2 className="text-title-section" data-submission-status={submission.status}>
          {text.name}
        </h2>
        <p className="text-body text-mute">{text.explanation}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-sm">
          <dt className="text-mute">Sent</dt>
          <dd>{formatDate(submission.submittedAt)}</dd>
          <dt className="text-mute">Last change</dt>
          <dd>{formatDate(submission.updatedAt)}</dd>
        </dl>
      </div>

      {submission.changeRequestMessage === null ? null : (
        <Part title="What our team asked for">
          <TeamMessage>{submission.changeRequestMessage}</TeamMessage>
        </Part>
      )}

      {submission.rejectionReason === null ? null : (
        <Part title="Why we cannot publish it">
          <TeamMessage>{submission.rejectionReason}</TeamMessage>
        </Part>
      )}

      {submission.canUpload ? (
        <Part title="Send new files">
          <p className="text-body text-mute">
            Add the changed files, then press “Send for review”. A new ZIP file or icon replaces the
            one you sent before.
          </p>
          <NewFiles token={token} submission={submission} limits={limits} onFinished={onChanged} />
        </Part>
      ) : null}

      {submission.canUpload || submission.files.length === 0 ? null : (
        <Part title="Your files">
          <ul className="flex flex-col gap-1 text-body-sm">
            {submission.files.map((file) => (
              <li key={file.id}>
                {`${FILE_ROLE_NAMES[file.role]}: ${file.fileName} (${formatFileSize(file.sizeBytes)})`}
              </li>
            ))}
          </ul>
        </Part>
      )}

      <Part title="History">
        <ol className="flex flex-col gap-1 text-body-sm">
          {submission.history.map((entry) => (
            <li key={`${entry.status}-${entry.at}`}>
              <span className="text-mute">{formatDate(entry.at)}</span>{' '}
              {SUBMISSION_STATUS_TEXTS[entry.status].name}
            </li>
          ))}
        </ol>
      </Part>
    </div>
  );
}

/** A status token that is missing, malformed, unknown or past its time: the API answers `404` alike. */
function InvalidLink(): JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-title-card">This link is not valid</h2>
      <p className="text-body text-mute">
        Open the newest link from our emails about your game, and make sure the whole address was
        copied.
      </p>
      <Link href={routes.submitGame()} className="text-body-sm">
        Go to the game submission page
      </Link>
    </div>
  );
}

/**
 * `/submit-game/status` (P6-FE-09): where the developer's submission stands, read with the emailed
 * status token (taken out of the address first): status, dates, the team's change request or reason,
 * and, when changes are requested, the upload area and "Send for review".
 */
export function SubmissionStatusView({ limits }: SubmissionStatusViewProps): JSX.Element {
  const { request, again } = useAddressTokenRequest(getSubmissionStatus);

  switch (request.kind) {
    case 'reading':
      return <FormAlert tone="info">Looking up your submission…</FormAlert>;
    case 'done':
      return (
        <StatusDetails
          token={request.token}
          submission={request.value}
          limits={limits}
          onChanged={again}
        />
      );
    case 'no-token':
      return <InvalidLink />;
    case 'failed':
      if (request.error instanceof ApiNotFoundError) {
        return <InvalidLink />;
      }
      return (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error">{publicFormErrorMessage(request.error)}</FormAlert>
          <Button type="button" size="md" onClick={again}>
            Try again
          </Button>
        </div>
      );
  }
}
