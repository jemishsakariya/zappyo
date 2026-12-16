'use client';

import { formatDate } from '@zappyo/utilities';
import type { AdminSubmission, SupportedDevice } from '@zappyo/validation';
import { ExternalLink, Eye, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { Button } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { FactList, VisitorText } from '@/components/inbox';
import { PageHeader } from '@/components/layout/page-header';
import { NotesThread } from '@/components/notes-thread';
import { StatusBadge } from '@/components/status-badge';
import { StatusTimeline } from '@/components/status-timeline';
import { useCan } from '@/hooks/use-can';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';
import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import { useAddSubmissionNote, useSubmission } from '../api/submissions.queries';
import {
  SUBMISSION_NOTE_LIMIT,
  emailsSentOf,
  previewProblemOf,
  submissionNotesOf,
  submissionTimelineOf,
} from '../lib/submission-review';

import { ReviewActions } from './review-actions';
import { SubmissionFilesList, SubmittedImages } from './submission-files';

/*
 * `/submissions/[submissionId]` (P6-AD-03; kyp/adminpanel/screens.md, Submissions): everything a reviewer
 * needs to judge a submission on one screen. Every text the developer wrote is shown as plain text with
 * its line breaks (kyp/adminpanel/security.md section 7); links they gave open in a new tab, without the
 * panel as referrer.
 */

const DEVICE_LABELS: Readonly<Record<SupportedDevice, string>> = {
  DESKTOP: 'Desktop',
  TABLET: 'Tablet',
  PHONE: 'Phone',
};

function dayText(iso: string | null, fallback: string): string {
  return iso === null ? fallback : (formatDate(iso, { locale: 'en-GB' }) ?? iso);
}

function timeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'short' }) ?? iso;
}

function devicesText(devices: readonly string[]): string {
  if (devices.length === 0) {
    return 'Not given';
  }
  const labels: Readonly<Record<string, string>> = DEVICE_LABELS;
  return devices.map((device) => labels[device] ?? device).join(', ');
}

/** One titled card of the review screen. */
function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <h2 id={id} className="text-title-small">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One labelled text the developer wrote. */
function SubmittedText({ label, text }: { label: string; text: string }): JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-body-sm font-semibold text-ink">{label}</h3>
      <VisitorText text={text} emptyText="Not given." />
    </div>
  );
}

/** Whether an address the developer gave may be opened: only `http` and `https` (security.md section 7). */
export function isWebAddress(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * An address the developer gave: shown as text, with an "Open" button that opens it in a new tab without
 * the panel as referrer. Any other kind of address stays text.
 */
function OutsideLink({ url, name }: { url: string; name: string }): JSX.Element {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="break-all">{url}</span>
      {isWebAddress(url) ? (
        <Button asChild variant="soft" size="sm">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={`Open ${name} in a new tab`}
          >
            <ExternalLink aria-hidden="true" className="size-4" />
            Open
          </a>
        </Button>
      ) : null}
    </span>
  );
}

function DeveloperSection({ submission }: { submission: AdminSubmission }): JSX.Element {
  const { developer } = submission;
  return (
    <Section id="submission-developer" title="Developer">
      <FactList
        facts={[
          [
            'Studio',
            <Link key="studio" href={routes.developer(developer.id)}>
              {developer.name}
            </Link>,
          ],
          ['Contact', developer.contactName === '' ? 'Not given' : developer.contactName],
          [
            'Email',
            <span key="email" className="flex flex-wrap items-center gap-2">
              <span className="break-all">{developer.email}</span>
              <StatusBadge
                kind="emailVerification"
                status={developer.isEmailVerified ? 'VERIFIED' : 'UNVERIFIED'}
              />
            </span>,
          ],
          [
            'Website',
            developer.website === null ? (
              'Not given'
            ) : (
              <OutsideLink key="website" url={developer.website} name="the developer’s website" />
            ),
          ],
        ]}
      />
    </Section>
  );
}

function GameSection({ submission }: { submission: AdminSubmission }): JSX.Element {
  return (
    <Section id="submission-game" title="Game">
      <FactList
        facts={[
          ['Type', GAME_TYPE_LABELS[submission.gameType]],
          [
            'Categories',
            submission.proposedCategories.length === 0
              ? 'None proposed'
              : submission.proposedCategories.join(', '),
          ],
          ['Devices', devicesText(submission.supportedDevices)],
          ...(submission.externalUrl === null
            ? []
            : [
                [
                  'Address',
                  <OutsideLink key="address" url={submission.externalUrl} name="the game" />,
                ] as const,
              ]),
          [
            'Rights',
            submission.hasDistributionRights
              ? 'The developer confirmed they may distribute this game.'
              : 'Not confirmed',
          ],
          [
            'Terms',
            `Accepted ${dayText(submission.acceptedTermsAt, '')} (${submission.acceptedTermsVersion})`,
          ],
          ['Email confirmed', dayText(submission.emailVerifiedAt, 'Not yet')],
          ['Submitted', dayText(submission.createdAt, '')],
        ]}
      />
      <SubmittedText label="Description" text={submission.description} />
      <SubmittedText label="Controls" text={submission.controls} />
      <SubmittedText label="Licensing" text={submission.licenseInfo} />
      <SubmittedText label="Existing ads or SDKs" text={submission.thirdPartySdkDetails} />
      <SubmittedText label="Other notes" text={submission.additionalNotes} />
    </Section>
  );
}

/** The private preview: a plain link (the page needs a full load, AD-0011), or why there is none. */
function PreviewSection({ submission }: { submission: AdminSubmission }): JSX.Element {
  const canReview = useCan('submissions.review');
  const problem = previewProblemOf(submission);
  return (
    <Section id="submission-preview" title="Private preview">
      {problem === null ? (
        <>
          <p className="flex items-start gap-2 text-body-sm">
            <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
            <span>
              The game passed the scan, but people have not checked it yet: it plays on its own
              address in a locked-down frame.
            </span>
          </p>
          {canReview ? (
            <Button asChild variant="solid" size="md" className="self-start">
              {/* A plain link: the preview page has its own security policy (AD-0011). */}
              <a href={routes.submissionPreview(submission.id)}>
                <Eye aria-hidden="true" className="size-4" />
                Open the preview
              </a>
            </Button>
          ) : (
            <p className="text-body-sm text-mute">
              Previewing a submission needs the permission to review submissions.
            </p>
          )}
        </>
      ) : (
        <p className="text-body-sm text-mute">{problem}</p>
      )}
    </Section>
  );
}

function EmailsSent({ submission }: { submission: AdminSubmission }): JSX.Element {
  const sent = emailsSentOf(submission);
  if (sent.length === 0) {
    return <p className="text-body-sm text-mute">No emails yet.</p>;
  }
  return (
    <ul aria-label="Emails sent" className="flex flex-col gap-1 text-body-sm">
      {sent.map((email) => (
        <li key={email.id} className="flex flex-wrap justify-between gap-2">
          <span className="text-ink">{email.label}</span>
          <time dateTime={email.createdAt} className="text-mute">
            {timeText(email.createdAt)}
          </time>
        </li>
      ))}
    </ul>
  );
}

/** Where the submission stands, when it is finished or waits for the developer. */
function StandingNotice({ submission }: { submission: AdminSubmission }): JSX.Element | null {
  if (submission.status === 'CONVERTED_TO_DRAFT' && submission.convertedGameId !== null) {
    return (
      <p
        role="note"
        className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm"
      >
        <span>This submission is now a draft game. It is not published.</span>
        <Link href={routes.game(submission.convertedGameId)} className="font-semibold">
          Open the draft game
        </Link>
      </p>
    );
  }
  if (submission.status === 'REJECTED' && submission.rejectionReason !== null) {
    return (
      <div
        role="note"
        className="flex flex-col gap-1 rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm"
      >
        <span className="font-semibold text-danger">Rejected</span>
        <span className="break-words whitespace-pre-wrap text-ink">
          {submission.rejectionReason}
        </span>
      </div>
    );
  }
  if (submission.status === 'CHANGES_REQUESTED' && submission.expiresAt !== null) {
    return (
      <p role="note" className="rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm">
        The developer has until {dayText(submission.expiresAt, '')} to send new files.
      </p>
    );
  }
  return null;
}

function SubmissionReview({ submission }: { submission: AdminSubmission }): JSX.Element {
  const canReview = useCan('submissions.review');
  const addNote = useAddSubmissionNote(submission.id);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={submission.gameTitle}
        description={`From ${submission.developer.name}`}
        status={<StatusBadge kind="submission" status={submission.status} />}
      />
      <StandingNotice submission={submission} />
      {submission.duplicateOfSubmissionId === null ? null : (
        <p role="note" className="rounded-md border border-line bg-surf2 px-4 py-3 text-body-sm">
          This developer sent a game with the same title before.{' '}
          <Link href={routes.submission(submission.duplicateOfSubmissionId)}>
            Open the earlier submission
          </Link>
        </p>
      )}
      <ReviewActions submission={submission} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <GameSection submission={submission} />
          <Section id="submission-files" title="Files and scan results">
            <SubmittedImages submission={submission} />
            <SubmissionFilesList submission={submission} />
          </Section>
          <PreviewSection submission={submission} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <DeveloperSection submission={submission} />
          <Section id="submission-notes" title="Internal notes">
            <NotesThread
              label="Internal notes"
              notes={submissionNotesOf(submission)}
              maxLength={SUBMISSION_NOTE_LIMIT}
              onAdd={
                canReview
                  ? async (message) => {
                      await addNote.mutateAsync(message);
                    }
                  : undefined
              }
              emptyText="No notes yet. Notes are for the team; the developer never sees them."
            />
          </Section>
          <Section id="submission-history" title="Status history">
            <StatusTimeline
              label="Status history"
              entries={submissionTimelineOf(submission)}
              renderValue={(value) => <StatusBadge kind="submission" status={value} />}
            />
          </Section>
          <Section id="submission-emails" title="Emails sent">
            <EmailsSent submission={submission} />
          </Section>
        </div>
      </div>
    </div>
  );
}

/** `/submissions/[submissionId]`: the review screen, with its loading, missing and error states. */
export function SubmissionScreen({ submissionId }: { submissionId: string }): JSX.Element {
  const query = useSubmission(submissionId);
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the submission">
        <PageHeaderSkeleton />
        <FormSkeleton fields={6} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    // A malformed id in the address is refused as invalid: for the admin it is the same missing page.
    if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
      return (
        <PageHeader
          title="This submission does not exist"
          description="Check the address, or go back to the submissions."
        />
      );
    }
    return (
      <LoadErrorState
        subject="this submission"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }
  return <SubmissionReview submission={query.data} />;
}
