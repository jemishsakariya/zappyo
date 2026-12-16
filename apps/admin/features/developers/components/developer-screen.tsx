'use client';

import type { AdminDeveloper } from '@zappyo/validation';
import Link from 'next/link';
import { useState, type JSX, type ReactNode } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { AppForm, TextareaField, useAppForm } from '@/components/form';
import { FactList, VisitorText } from '@/components/inbox';
import { PageHeader } from '@/components/layout/page-header';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { routes } from '@/lib/routes';
import { isApiError } from '@/services/api-error';

import {
  useDeveloper,
  useFetchLatestDeveloper,
  useUpdateDeveloper,
} from '../api/developers.queries';
import {
  DeveloperNotesFormSchema,
  countText,
  dayText,
  type DeveloperNotesValues,
} from '../lib/developers';

/** One titled card of the developer page. */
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
      className="flex flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <h2 id={id} className="text-title-small">
        {title}
      </h2>
      {children}
    </section>
  );
}

function notesOf(developer: AdminDeveloper): DeveloperNotesValues {
  return { internalNotes: developer.internalNotes };
}

/** The team's notes about the developer: a form with `submissions.review`, plain text without. */
function InternalNotes({ developer }: { developer: AdminDeveloper }): JSX.Element {
  const mayEdit = useCan('submissions.review');
  const form = useAppForm(DeveloperNotesFormSchema, notesOf(developer));
  const [updatedAt, setUpdatedAt] = useState(developer.updatedAt);
  const update = useUpdateDeveloper();
  const fetchLatest = useFetchLatestDeveloper();
  if (!mayEdit) {
    return <VisitorText text={developer.internalNotes} emptyText="No notes yet." />;
  }
  return (
    <AppForm
      form={form}
      label="Internal notes"
      saveLabel="Save notes"
      savedMessage="Notes saved"
      fieldLabels={{ internalNotes: 'Internal notes' }}
      className="max-w-none gap-4"
      onSave={async (values) => {
        const saved = await update.mutateAsync({
          developerId: developer.id,
          body: { internalNotes: values.internalNotes, updatedAt },
        });
        setUpdatedAt(saved.updatedAt);
        return notesOf(saved);
      }}
      onReloadLatest={async () => {
        const latest = await fetchLatest(developer.id);
        setUpdatedAt(latest.updatedAt);
        form.reset(notesOf(latest));
      }}
    >
      <TextareaField<DeveloperNotesValues>
        name="internalNotes"
        label="Internal notes"
        rows={5}
        hint="Staff only, up to 10,000 characters. The developer never sees these notes."
      />
    </AppForm>
  );
}

function SubmissionsList({ developer }: { developer: AdminDeveloper }): JSX.Element {
  if (developer.submissions.length === 0) {
    return <p className="text-body-sm text-mute">No submissions.</p>;
  }
  return (
    <ul aria-label="Submissions" className="flex flex-col divide-y divide-line">
      {developer.submissions.map((submission) => (
        <li key={submission.id} className="flex flex-wrap items-center gap-3 py-2 text-body-sm">
          <Link
            href={routes.submission(submission.id)}
            className="min-w-0 flex-1 font-semibold break-words text-ink no-underline hover:underline"
          >
            {submission.gameTitle}
          </Link>
          <StatusBadge kind="submission" status={submission.status} />
          <time dateTime={submission.createdAt} className="text-mute">
            {dayText(submission.createdAt)}
          </time>
        </li>
      ))}
    </ul>
  );
}

function GamesList({ developer }: { developer: AdminDeveloper }): JSX.Element {
  if (developer.games.length === 0) {
    return (
      <p className="text-body-sm text-mute">
        No games yet. A game is made from an approved submission.
      </p>
    );
  }
  return (
    <ul aria-label="Games" className="flex flex-col divide-y divide-line">
      {developer.games.map((game) => (
        <li key={game.id} className="flex flex-wrap items-center gap-3 py-2 text-body-sm">
          <Link
            href={routes.game(game.id)}
            className="min-w-0 flex-1 font-semibold break-words text-ink no-underline hover:underline"
          >
            {game.title}
          </Link>
          <StatusBadge kind="game" status={game.status} />
        </li>
      ))}
    </ul>
  );
}

function DeveloperDetails({ developer }: { developer: AdminDeveloper }): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={developer.name}
        description={developer.email}
        status={
          <StatusBadge
            kind="emailVerification"
            status={developer.isEmailVerified ? 'VERIFIED' : 'UNVERIFIED'}
          />
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="developer-details" title="Details">
          <FactList
            facts={[
              ['Contact', developer.contactName === '' ? 'Not given' : developer.contactName],
              ['Email', developer.email],
              [
                'Website',
                developer.website === null ? (
                  'Not given'
                ) : (
                  <a href={developer.website} target="_blank" rel="noopener noreferrer">
                    {developer.website}
                  </a>
                ),
              ],
              ['Email verified', dayText(developer.emailVerifiedAt, 'Not yet')],
              ['First seen', dayText(developer.createdAt)],
              ['Last submission', dayText(developer.lastSubmissionAt)],
            ]}
          />
        </Section>
        <Section id="developer-notes" title="Internal notes">
          <InternalNotes developer={developer} />
        </Section>
        <Section
          id="developer-submissions"
          title={`Submissions (${countText(developer.submissionsCount, 'submission', 'submissions')})`}
        >
          <SubmissionsList developer={developer} />
        </Section>
        <Section
          id="developer-games"
          title={`Games (${countText(developer.gamesCount, 'game', 'games')})`}
        >
          <GamesList developer={developer} />
        </Section>
      </div>
    </div>
  );
}

/** `/developers/[developerId]` (P6-AD-11): who the developer is, what they sent and the team's notes. */
export function DeveloperScreen({ developerId }: { developerId: string }): JSX.Element {
  const query = useDeveloper(developerId);
  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the developer">
        <PageHeaderSkeleton />
        <FormSkeleton fields={4} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    // A malformed id in the address is refused as invalid: for the admin it is the same missing page.
    if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
      return (
        <PageHeader
          title="This developer does not exist"
          description="Check the address, or go back to the developers."
        />
      );
    }
    return (
      <LoadErrorState
        subject="this developer"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }
  return <DeveloperDetails developer={query.data} />;
}
