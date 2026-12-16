'use client';

import type { AdminFaqGroup } from '@zappyo/validation';
import { useState, type JSX, type RefObject } from 'react';

import type { RowAction } from '@/components/data-table';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useDeleteFaqGroup, useReloadFaqGroups } from '../api/faqs.queries';
import type { FaqOwner } from '../lib/group-form';

import { FaqGroupDialog } from './faq-group-dialog';

/** The open dialog: a new group, editing one, or the delete question, and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit' | 'delete'; groupId: string; opener: HTMLElement | null };

/** "1 question", "3 questions". */
function questionsText(count: number): string {
  return count === 1 ? '1 question' : `${String(count)} questions`;
}

type FaqGroupDialogs = {
  /** Opens the dialog of a new group. */
  openNew: (opener: HTMLElement | null) => void;
  /** The group's menu: Edit group… and Delete group…. */
  actionsFor: (group: AdminFaqGroup) => RowAction[];
  /** The open dialog, if any: render it once, beside the groups. */
  dialogs: JSX.Element | null;
};

/**
 * The group dialogs of a list of FAQ groups (P4-AD-14, P4-AD-15): new, edit and delete, shared by `/faqs`
 * and the FAQ section of the game and category editors. With an `owner`, a new group belongs to it.
 */
export function useFaqGroupDialogs({
  groups,
  fallbackFocusTo,
  owner,
}: {
  groups: readonly AdminFaqGroup[];
  /** Gets focus when the button that opened a dialog is gone (after a delete). */
  fallbackFocusTo: RefObject<HTMLElement | null>;
  owner?: FaqOwner | undefined;
}): FaqGroupDialogs {
  const reload = useReloadFaqGroups();
  const remove = useDeleteFaqGroup();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  // Counts the reloads after a stale save: a new count opens the edit dialog afresh on the latest group.
  const [reloads, setReloads] = useState(0);
  // Read from the list as it is now, so the dialogs show what another admin changed meanwhile.
  const chosen =
    open === null || open.kind === 'new'
      ? undefined
      : groups.find((group) => group.id === open.groupId);

  function close(): void {
    setOpen(null);
  }

  function actionsFor(group: AdminFaqGroup): RowAction[] {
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

  let dialogs: JSX.Element | null = null;
  if (open?.kind === 'new') {
    dialogs = (
      <FaqGroupDialog
        group={null}
        owner={owner}
        onClose={close}
        onReloadLatest={reload}
        returnFocusTo={{ current: open.opener }}
        fallbackFocusTo={fallbackFocusTo}
      />
    );
  } else if (open?.kind === 'edit' && chosen !== undefined) {
    dialogs = (
      <FaqGroupDialog
        key={reloads}
        group={chosen}
        onClose={close}
        onReloadLatest={async () => {
          await reload();
          setReloads((count) => count + 1);
        }}
        returnFocusTo={{ current: open.opener }}
        fallbackFocusTo={fallbackFocusTo}
      />
    );
  } else if (open?.kind === 'delete' && chosen !== undefined) {
    dialogs = (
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
        fallbackFocusTo={fallbackFocusTo}
        onConfirm={async () => {
          await remove.mutateAsync(chosen.id);
          toast.success(`${chosen.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
        }}
      />
    );
  }

  return {
    openNew: (opener) => {
      setOpen({ kind: 'new', opener });
    },
    actionsFor,
    dialogs,
  };
}
