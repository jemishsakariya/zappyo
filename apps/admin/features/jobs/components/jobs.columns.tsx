import type { SystemJob } from '@zappyo/validation';

import type { DataTableColumn } from '@/components/data-table';
import { StatusBadge } from '@/components/status-badge';

import { attemptsText, jobNameLabel, queueLabel } from '../lib/jobs';

import { jobTimeText } from './job-time';

/**
 * The jobs list's columns (P7-AD-09): the job's name opens its drawer. Newest first; the API has one order,
 * so no column sorts. Only the fields the API returns are shown: never a payload.
 */
export function jobColumns({
  onOpen,
}: {
  onOpen: (jobId: string) => void;
}): DataTableColumn<SystemJob>[] {
  return [
    {
      id: 'name',
      header: 'Job',
      card: 'title',
      cell: (job) => (
        <div className="flex min-w-0 flex-col">
          <button
            type="button"
            onClick={() => {
              onOpen(job.id);
            }}
            className="cursor-pointer text-start font-semibold break-words text-ink hover:underline"
          >
            {jobNameLabel(job.name)}
          </button>
          <code className="text-meta break-all text-mute">{job.id}</code>
        </div>
      ),
    },
    {
      id: 'state',
      header: 'State',
      card: 'status',
      cell: (job) => <StatusBadge kind="job" status={job.state} />,
    },
    { id: 'queue', header: 'Queue', cell: (job) => queueLabel(job.queue) },
    { id: 'attempts', header: 'Tries', hideBelow: 'lg', cell: (job) => attemptsText(job) },
    {
      id: 'createdAt',
      header: 'Added',
      widthClass: 'w-48',
      cell: (job) => <time dateTime={job.createdAt}>{jobTimeText(job.createdAt)}</time>,
    },
    {
      id: 'finishedAt',
      header: 'Finished',
      widthClass: 'w-48',
      hideBelow: 'xl',
      cell: (job) =>
        job.finishedAt === null ? (
          <span className="text-mute">Not yet</span>
        ) : (
          <time dateTime={job.finishedAt}>{jobTimeText(job.finishedAt)}</time>
        ),
    },
  ];
}
