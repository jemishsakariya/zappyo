'use client';

import type { SystemJob } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { DrawerSection, FactList, InboxDrawer } from '@/components/inbox';
import { StatusBadge } from '@/components/status-badge';
import { routes } from '@/lib/routes';

import { attemptsText, jobNameLabel, queueLabel } from '../lib/jobs';

import { jobTimeText } from './job-time';

function timeOrNot(iso: string | null, missing: string): ReactNode {
  return iso === null ? missing : <time dateTime={iso}>{jobTimeText(iso)}</time>;
}

/** Links to what the job works on: a game, its build, a submission. */
function WorksOn({ job }: { job: SystemJob }): JSX.Element | null {
  const links: Array<readonly [string, ReactNode]> = [];
  if (job.gameId !== null) {
    links.push([
      'Game',
      <Link key="game" href={routes.game(job.gameId)} className="text-acc underline">
        Open the game
      </Link>,
    ]);
  }
  if (job.buildId !== null) {
    // A build's page needs its game; a job that names only the build (`process-build`) shows its id.
    links.push([
      'Build',
      job.gameId === null ? (
        <code key="build" className="break-all">
          {job.buildId}
        </code>
      ) : (
        <Link
          key="build"
          href={routes.gameBuild(job.gameId, job.buildId)}
          className="text-acc underline"
        >
          Open the build
        </Link>
      ),
    ]);
  }
  if (job.submissionId !== null) {
    links.push([
      'Submission',
      <Link
        key="submission"
        href={routes.submission(job.submissionId)}
        className="text-acc underline"
      >
        Open the submission
      </Link>,
    ]);
  }
  if (links.length === 0) {
    return null;
  }
  return (
    <DrawerSection title="Works on">
      <FactList facts={links} />
    </DrawerSection>
  );
}

/**
 * The drawer of one job (P7-AD-09): its facts, what it works on and its last error. A job's data (its
 * payload) is never shown: the API does not send it, as an email job's data holds one-time links. The job
 * comes from the list's current page; there is no route for one job.
 */
export function JobDrawer({
  jobId,
  job,
  onClose,
}: {
  jobId: string | null;
  job: SystemJob | undefined;
  onClose: () => void;
}): JSX.Element {
  let body: JSX.Element;
  if (job === undefined) {
    body = (
      <p className="text-body-sm text-mute">
        This job is not on the page shown. It may have finished and been cleared: completed jobs are
        kept for a day and failed jobs for 14 days.
      </p>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <FactList
          facts={[
            ['State', <StatusBadge key="state" kind="job" status={job.state} />],
            ['Queue', queueLabel(job.queue)],
            ['Job', <code key="name">{job.name}</code>],
            [
              'Job id',
              <code key="id" className="break-all">
                {job.id}
              </code>,
            ],
            ['Tries', attemptsText(job)],
            ['Added', timeOrNot(job.createdAt, 'Not recorded')],
            ['Started', timeOrNot(job.processedAt, 'Not started')],
            ['Finished', timeOrNot(job.finishedAt, 'Not finished')],
          ]}
        />
        <WorksOn job={job} />
        <DrawerSection title="Error">
          {job.failedReason === null ? (
            <p className="text-body-sm text-mute">No error was recorded.</p>
          ) : (
            <pre className="rounded-md bg-surf2 p-3 text-meta break-words whitespace-pre-wrap text-ink">
              {job.failedReason}
            </pre>
          )}
        </DrawerSection>
        <p className="text-meta text-mute">
          A job’s data is never shown here: it can hold one-time links sent to people.
        </p>
      </div>
    );
  }
  return (
    <InboxDrawer
      open={jobId !== null}
      title={job === undefined ? 'Job' : jobNameLabel(job.name)}
      onClose={onClose}
    >
      {body}
    </InboxDrawer>
  );
}
