'use client';

import { ListFaqGroupsQuerySchema, type AdminFaqGroup } from '@zappyo/validation';
import { MessageCircleQuestion, Plus } from 'lucide-react';
import { useId, useRef, type JSX } from 'react';

import { Button, EmptyState, Select, Skeleton } from '@zappyo/ui';

import { DataTablePagination, type PageStep } from '@/components/data-table/data-table-pagination';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useFaqGroups } from '../api/faqs.queries';
import { SCOPE_OPTIONS } from '../lib/faq-scopes';

import { FaqGroupCard } from './faq-group-card';
import { useFaqGroupDialogs } from './use-faq-group-dialogs';

const NO_GROUPS: readonly AdminFaqGroup[] = [];

function NewGroupButton({ onOpen }: { onOpen: (opener: HTMLElement) => void }): JSX.Element {
  return (
    <Button
      variant="accent"
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
    >
      <Plus aria-hidden="true" />
      New group
    </Button>
  );
}

function GroupListSkeleton(): JSX.Element {
  return (
    <LoadingRegion label="Loading the FAQ groups">
      <div aria-hidden="true" className="flex flex-col gap-4">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-40" />
        ))}
      </div>
    </LoadingRegion>
  );
}

/** The scope filter, kept in the URL (`?scope=GAME`). */
function ScopeFilter({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (scope: string | null) => void;
}): JSX.Element {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-body-sm text-mute">
        Shown on
      </label>
      <Select
        id={id}
        className="h-9 w-48"
        value={value ?? ''}
        onChange={(event) => {
          onChange(event.target.value === '' ? null : event.target.value);
        }}
      >
        <option value="">Every place</option>
        {SCOPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

/**
 * `/faqs` (P4-AD-14; kyp/adminpanel/screens.md): every FAQ group, each with its questions in the
 * `FaqEditor`, filtered by where it shows. Site and developer groups are made here; a game or category
 * group too, by picking the game or category. Every change saves at once.
 */
export function FaqsScreen(): JSX.Element {
  const table = useUrlTableState(ListFaqGroupsQuerySchema);
  const pageStep = useRef<PageStep | null>(null);
  const groups = useFaqGroups(table.params);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = groups.data?.data ?? NO_GROUPS;
  const { openNew, actionsFor, dialogs } = useFaqGroupDialogs({
    groups: list,
    fallbackFocusTo: heading,
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="FAQs"
        headingRef={heading}
        description="The questions and answers of the website, in groups. Drag a question, or use its menu, to move it. Each change saves at once."
        actions={<NewGroupButton onOpen={openNew} />}
      />
      <ScopeFilter
        value={table.filters.scope}
        onChange={(scope) => {
          table.setFilter('scope', scope);
        }}
      />
      {groups.isPending ? <GroupListSkeleton /> : null}
      {groups.isError ? (
        <LoadErrorState
          subject="the FAQ groups"
          error={groups.error}
          onRetry={() => {
            void groups.refetch();
          }}
        />
      ) : null}
      {groups.isSuccess && list.length === 0 ? (
        <EmptyState
          icon={<MessageCircleQuestion />}
          title={table.isFiltered ? 'No groups here' : 'No FAQ groups yet'}
          description={
            table.isFiltered
              ? 'No FAQ group shows in this place. Choose another place, or add a group.'
              : 'The website shows no questions. Add the first group.'
          }
          action={<NewGroupButton onOpen={openNew} />}
        />
      ) : null}
      {groups.isSuccess && list.length > 0 ? (
        <>
          <div className="flex flex-col gap-4">
            {list.map((group) => (
              <FaqGroupCard key={group.id} group={group} actions={actionsFor(group)} />
            ))}
          </div>
          <DataTablePagination
            meta={groups.data.meta}
            shownRows={list.length}
            handOverRef={pageStep}
            onPage={table.setPage}
            onPageSize={table.setPageSize}
          />
        </>
      ) : null}
      {dialogs}
    </div>
  );
}
