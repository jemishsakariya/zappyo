'use client';

import { Inbox } from 'lucide-react';
import { useRef, type JSX } from 'react';

import { DataTable } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useSubmissions } from '../api/submissions.queries';
import {
  SUBMISSION_GAME_TYPE_FILTER,
  SUBMISSION_STATUS_FILTER,
  SubmissionsQueueSchema,
  submissionsListQuery,
} from '../lib/submissions-queue';

import { SUBMISSION_COLUMNS } from './submissions.columns';

/**
 * `/submissions` (P6-AD-02; kyp/adminpanel/screens.md, Submissions): the developer submissions, opening on
 * the ones that need review (what the sidebar counts), oldest first so whoever waited longest is next.
 * Filtered, searched and paged by the API, with the state in the URL.
 */
export function SubmissionsScreen(): JSX.Element {
  const state = useUrlTableState(SubmissionsQueueSchema);
  const query = useSubmissions(submissionsListQuery(state.params));
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Submissions"
        headingRef={heading}
        description="Games developers sent with the developer form. Open one to read it, preview it and decide."
      />
      <DataTable
        label="Submissions"
        subject="the submissions"
        columns={SUBMISSION_COLUMNS}
        query={query}
        state={state}
        getRowId={(submission) => submission.id}
        getRowLabel={(submission) => submission.gameTitle}
        searchLabel="Search by title, developer or email"
        filters={[SUBMISSION_STATUS_FILTER, SUBMISSION_GAME_TYPE_FILTER]}
        fallbackFocusTo={heading}
        emptyIcon={<Inbox />}
        emptyTitle="Nothing needs review"
        emptyHint="A submission appears here once its email is confirmed and its files passed the scan. Choose “All statuses” to see the others."
      />
    </div>
  );
}
