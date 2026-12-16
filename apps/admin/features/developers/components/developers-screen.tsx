'use client';

import { Code } from 'lucide-react';
import { useRef, type JSX } from 'react';

import { DataTable } from '@/components/data-table';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useDevelopers } from '../api/developers.queries';
import { DevelopersQuerySchema, VERIFIED_FILTER } from '../lib/developers';

import { DEVELOPER_COLUMNS } from './developers.columns';

/**
 * `/developers` (P6-AD-11; kyp/adminpanel/screens.md, Submissions): the studios that sent games, with how
 * many submissions and games each has. A developer is made by their first submission, so there is no New
 * button.
 */
export function DevelopersScreen(): JSX.Element {
  const state = useUrlTableState(DevelopersQuerySchema);
  const query = useDevelopers(state.params);
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Developers"
        headingRef={heading}
        description="Studios and people who sent a game with the developer form. Open one to see their submissions, games and the team’s notes."
      />
      <DataTable
        label="Developers"
        subject="the developers"
        columns={DEVELOPER_COLUMNS}
        query={query}
        state={state}
        getRowId={(developer) => developer.id}
        getRowLabel={(developer) => developer.name}
        searchLabel="Search by name or email"
        filters={[VERIFIED_FILTER]}
        fallbackFocusTo={heading}
        emptyIcon={<Code />}
        emptyTitle="No developers yet"
        emptyHint="A developer appears here when they send their first game."
      />
    </div>
  );
}
