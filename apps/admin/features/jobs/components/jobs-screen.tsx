'use client';

import { ListChecks } from 'lucide-react';
import { useMemo, useRef, type JSX } from 'react';

import { DataTable } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { useOpenItem } from '@/hooks/use-open-item';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useJobs } from '../api/jobs.queries';
import { JOB_QUEUE_FILTER, JOB_STATE_FILTER, JobsUrlSchema } from '../lib/jobs';

import { JobDrawer } from './job-drawer';
import { jobColumns } from './jobs.columns';
import { JobsNav } from './jobs-nav';
import { QueueCards } from './queue-cards';

/**
 * `/system/jobs` (P7-AD-09; kyp/adminpanel/screens.md, System): a card per queue, then the jobs, newest
 * first, by queue and state (in the URL). A job opens in a drawer (`?open={id}`) with its last error. Read
 * only: a failed build is retried from Failed uploads.
 */
export function JobsScreen(): JSX.Element {
  const state = useUrlTableState(JobsUrlSchema);
  const query = useJobs(state.params);
  const { openId, open, close } = useOpenItem();
  const heading = useRef<HTMLHeadingElement>(null);
  const columns = useMemo(() => jobColumns({ onOpen: open }), [open]);
  const openJob = query.data?.data.find((job) => job.id === openId);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Jobs"
        headingRef={heading}
        description="The background work: processing builds and images, sending emails, adding up analytics and cleaning storage."
      />
      <JobsNav current="jobs" />
      <QueueCards />
      <DataTable
        label="Jobs"
        subject="the jobs"
        columns={columns}
        query={query}
        state={state}
        getRowId={(job) => job.id}
        getRowLabel={(job) => job.id}
        filters={[JOB_QUEUE_FILTER, JOB_STATE_FILTER]}
        fallbackFocusTo={heading}
        emptyIcon={<ListChecks />}
        emptyTitle="No jobs"
        emptyHint="Jobs appear here while they wait or run, then for a day when completed and 14 days when failed."
      />
      <JobDrawer jobId={openId} job={openJob} onClose={close} />
    </div>
  );
}
