'use client';

import { ListFaqGroupsQuerySchema, type AdminFaqGroup } from '@zappyo/validation';
import { MessageCircleQuestion, Plus } from 'lucide-react';
import { useId, useRef, useState, type JSX } from 'react';

import { Button, EmptyState, Select, Skeleton } from '@zappyo/ui';

import type { RowAction } from '@/components/data-table';
import { DataTablePagination } from '@/components/data-table/data-table-pagination';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useDeleteFaqGroup, useFaqGroups, useReloadFaqGroups } from '../api/faqs.queries';
import { SCOPE_OPTIONS } from '../lib/faq-scopes';

import { FaqGroupCard } from './faq-group-card';
import { FaqGroupDialog } from './faq-group-dialog';

/** The open dialog: a new group, editing one, or the delete question, and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit' | 'delete'; groupId: string; opener: HTMLElement | null };

const NO_GROUPS: readonly AdminFaqGroup[] = [];

/** "1 question", "3 questions". */
function questionsText(count: number): string {
  return count === 1 ? '1 question' : `${String(count)} questions`;
}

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
  const groups = useFaqGroups(table.params);
  const reload = useReloadFaqGroups();
  const remove = useDeleteFaqGroup();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const [reloads, setReloads] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = groups.data?.data ?? NO_GROUPS;
  const chosen =
    open === null || open.kind === 'new'
      ? undefined
      : list.find((group) => group.id === open.groupId);

  function openNew(opener: HTMLElement): void {
    setOpen({ kind: 'new', opener });
  }

  function close(): void {
    setOpen(null);
  }

  function groupActions(group: AdminFaqGroup): RowAction[] {
    return [
      {
        label: 'Edit group…',
        onSelect: (opener) => {
          setOpen({ kind: 'edit', groupId: group.id, opener });
        },
      },
      {
        label: 'Delete group…',
        destructive: true,
        onSelect: (opener) => {
          setOpen({ kind: 'delete', groupId: group.id, opener });
        },
      },
    ];
  }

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
              <FaqGroupCard key={group.id} group={group} actions={groupActions(group)} />
            ))}
          </div>
          <DataTablePagination
            meta={groups.data.meta}
            shownRows={list.length}
            onPage={table.setPage}
            onPageSize={table.setPageSize}
          />
        </>
      ) : null}
      {open?.kind === 'new' ? (
        <FaqGroupDialog
          group={null}
          onClose={close}
          onReloadLatest={reload}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <FaqGroupDialog
          key={reloads}
          group={chosen}
          onClose={close}
          onReloadLatest={async () => {
            await reload();
            setReloads((count) => count + 1);
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'delete' && chosen !== undefined ? (
        <ConfirmDialog
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              close();
            }
          }}
          title={`Delete "${chosen.title}"?`}
          description={`The group and its ${questionsText(chosen.faqs.length)} disappear from the website. This cannot be undone.`}
          confirmLabel="Delete group"
          tone="danger"
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
          onConfirm={async () => {
            await remove.mutateAsync(chosen.id);
            toast.success(`${chosen.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
          }}
        />
      ) : null}
    </div>
  );
}
