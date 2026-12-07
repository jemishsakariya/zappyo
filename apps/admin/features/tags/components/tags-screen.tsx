'use client';

import { ListTagsQuerySchema, type AdminTag } from '@zappyo/validation';
import { Plus, Tags } from 'lucide-react';
import { useMemo, useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';

import { useDeleteTag, useTags } from '../api/tags.queries';

import { MergeTagDialog } from './merge-tag-dialog';
import { TagDialog } from './tag-dialog';
import { tagColumns } from './tags.columns';

/** The open dialog: a new tag, or the edit or merge dialog of one tag, and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit' | 'merge'; tagId: string; opener: HTMLElement | null };

/** The button that opens the empty dialog, in the page header and in the empty state. */
function NewTagButton({ onOpen }: { onOpen: (opener: HTMLElement) => void }): JSX.Element {
  return (
    <Button
      variant="accent"
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
    >
      <Plus aria-hidden="true" />
      New tag
    </Button>
  );
}

/**
 * `/tags` (kyp/adminpanel/screens.md): every tag with its published games, searchable and sortable.
 * Creating and editing happen in a dialog; the row menu also merges a duplicate into another tag and
 * deletes a tag.
 */
export function TagsScreen(): JSX.Element {
  const state = useUrlTableState(ListTagsQuerySchema);
  const query = useTags(state.params);
  const remove = useDeleteTag();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  // Counts the reloads after a stale save: a new count opens the edit dialog afresh on the latest tag.
  const [reloads, setReloads] = useState(0);
  // Focus goes to the heading after a delete or merge, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  // Read from the page as it is now, so the dialogs show what another admin changed meanwhile.
  const chosen =
    open === null || open.kind === 'new'
      ? undefined
      : query.data?.data.find((tag) => tag.id === open.tagId);

  // Made once: new columns on every render would draw new cells, and the name button would lose focus.
  const columns = useMemo(
    () =>
      tagColumns((tag, opener) => {
        setOpen({ kind: 'edit', tagId: tag.id, opener });
      }),
    [],
  );

  function close(): void {
    setOpen(null);
  }

  function openNew(opener: HTMLElement): void {
    setOpen({ kind: 'new', opener });
  }

  function rowActions(tag: AdminTag): RowAction[] {
    return [
      {
        label: 'Edit…',
        onSelect: (opener) => {
          setOpen({ kind: 'edit', tagId: tag.id, opener });
        },
      },
      {
        label: 'Merge into another tag…',
        destructive: true,
        onSelect: (opener) => {
          setOpen({ kind: 'merge', tagId: tag.id, opener });
        },
      },
      {
        label: 'Delete…',
        destructive: true,
        confirm: {
          title: `Delete "${tag.name}"?`,
          description: `It is taken off every game that has it, and deleted. This cannot be undone.`,
          confirmLabel: 'Delete tag',
          tone: 'danger',
        },
        onSelect: async () => {
          await remove.mutateAsync(tag.id);
          toast.success(`${tag.name} deleted`);
        },
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tags"
        headingRef={heading}
        description="Tags describe what a game is like. Merge duplicates so each idea has one tag."
        actions={<NewTagButton onOpen={openNew} />}
      />
      <DataTable
        label="Tags"
        subject="the tags"
        columns={columns}
        query={query}
        state={state}
        getRowId={(tag) => tag.id}
        getRowLabel={(tag) => tag.name}
        searchLabel="Search by name or slug"
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<Tags />}
        emptyTitle="No tags yet"
        emptyHint="Tags describe what a game is like: puzzle, two players, pixel art. Add the first one."
        emptyAction={<NewTagButton onOpen={openNew} />}
      />
      {open?.kind === 'new' ? (
        <TagDialog
          tag={null}
          onClose={close}
          onStale={async () => {
            await query.refetch();
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <TagDialog
          key={reloads}
          tag={chosen}
          onClose={close}
          onStale={async () => {
            await query.refetch();
            setReloads((count) => count + 1);
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'merge' && chosen !== undefined ? (
        <MergeTagDialog
          tag={chosen}
          onClose={close}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
    </div>
  );
}
