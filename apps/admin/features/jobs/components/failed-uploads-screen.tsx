'use client';

import { PaginationQuerySchema } from '@zappyo/validation';
import { PackageX } from 'lucide-react';
import { useRef, type JSX } from 'react';

import { DataTable } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useCan } from '@/hooks/use-can';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useFailedBuilds, useRetryFailedBuild } from '../api/jobs.queries';

import { buildName, failedUploadActions, failedUploadColumns } from './failed-uploads.columns';
import { JobsNav } from './jobs-nav';

const COLUMNS = failedUploadColumns();

/**
 * `/system/jobs/failed-uploads` (P7-AD-09): the builds that failed or were rejected, newest first, each
 * linked to its game and build with the reason. Retry (`builds.upload`) queues a failed build again
 * through the build's own route; a rejected build never offers it.
 */
export function FailedUploadsScreen(): JSX.Element {
  const state = useUrlTableState(PaginationQuerySchema);
  const query = useFailedBuilds(state.params);
  const retry = useRetryFailedBuild();
  const mayUpload = useCan('builds.upload');
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Jobs"
        headingRef={heading}
        description="The background work: processing builds and images, sending emails, adding up analytics and cleaning storage."
      />
      <JobsNav current="failed-uploads" />
      <DataTable
        label="Failed uploads"
        subject="the failed uploads"
        columns={COLUMNS}
        query={query}
        state={state}
        getRowId={(build) => build.id}
        getRowLabel={buildName}
        rowActions={(build) =>
          failedUploadActions(build, {
            mayUpload,
            onRetry: async (chosen) => {
              await retry.mutateAsync(chosen);
              toast.success(`${buildName(chosen)} queued again`);
            },
          })
        }
        fallbackFocusTo={heading}
        emptyIcon={<PackageX />}
        emptyTitle="No failed uploads"
        emptyHint="Builds that fail processing or are rejected by the checks appear here, with the reason."
      />
    </div>
  );
}
