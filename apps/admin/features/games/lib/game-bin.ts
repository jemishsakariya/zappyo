/*
 * The words of duplicate, the bin and Delete forever (kyp/adminpanel/game-management-flow.md, Step 12).
 * The panel calls the place "the bin" everywhere; its page is `/games/trash`.
 */
import type { ConfirmSpec } from '@/components/data-table';

/** Asks before a game goes to the bin. Undo is offered afterwards, in the toast. */
export function moveToBinConfirm(title: string): ConfirmSpec {
  return {
    title: `Move '${title}' to the bin?`,
    description: 'It leaves the website at once. You can restore it from the bin.',
    confirmLabel: 'Move to bin',
    tone: 'danger',
  };
}

/** Asks before a game is deleted for good: the admin types its title. */
export function deleteForeverConfirm(title: string): ConfirmSpec {
  return {
    title: `Delete '${title}' forever?`,
    description:
      'The game, every version of it and all their files are removed. This cannot be undone.',
    confirmLabel: 'Delete forever',
    tone: 'danger',
    typedConfirmation: title,
  };
}

export const BIN_TOASTS = {
  moved: (title: string): string => `'${title}' moved to the bin`,
  restored: (title: string): string => `'${title}' restored`,
  deletedForever: (title: string): string => `'${title}' deleted forever`,
  duplicated: (copyTitle: string): string => `Copy created: '${copyTitle}'`,
} as const;

/** The fallback words when a restore fails without a message from the API. */
export const RESTORE_FAILED = 'The game could not be restored. Try again from the bin.';
