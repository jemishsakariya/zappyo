/*
 * The words of the bin of pages and blog posts (P8-AD-11; kyp/adminpanel/conventions.md section 4). As for
 * games (features/games/lib/game-bin.ts), the panel calls the place "the bin". Unlike a game, a restored
 * page or post comes back as a draft: it was off the website while it was in the bin.
 */
import type { ConfirmSpec } from '@/components/data-table';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

/** What a bin holds: CMS pages or blog posts. */
export type BinnedContentKind = 'page' | 'post';

/** What else goes when an item is moved to the bin, and does not come back with a restore. */
const LEFT_BEHIND: Record<BinnedContentKind, string> = {
  page: 'The menus stop linking to it.',
  post: 'Other posts stop listing it as related.',
};

/** What to do after a restore, past publishing it again. */
const AFTER_RESTORE: Record<BinnedContentKind, string> = {
  page: ' Add it to a menu again if it was in one.',
  post: '',
};

/** Asks before a page or post goes to the bin. Undo is offered afterwards, in the toast. */
export function moveToBinConfirm(kind: BinnedContentKind, title: string): ConfirmSpec {
  return {
    title: `Move '${title}' to the bin?`,
    description: `It leaves the website at once. ${LEFT_BEHIND[kind]} You can restore it from the bin as a draft.`,
    confirmLabel: `Move ${kind} to bin`,
    tone: 'danger',
  };
}

/** Asks before a page or post leaves the bin, as it does not come back as it was. */
export function restoreConfirm(kind: BinnedContentKind, title: string): ConfirmSpec {
  return {
    title: `Restore '${title}'?`,
    description: `It comes back as a draft with its revisions and SEO fields, and stays off the website until you publish it.${AFTER_RESTORE[kind]}`,
    confirmLabel: `Restore ${kind}`,
  };
}

export const CONTENT_BIN_TOASTS = {
  moved: (title: string): string => `'${title}' moved to the bin. ${WEBSITE_UPDATE_NOTE}`,
  restored: (title: string): string => `'${title}' restored as a draft`,
} as const;

/** The fallback words when a restore fails without a message from the API. */
export function restoreFailedMessage(kind: BinnedContentKind): string {
  return `The ${kind} could not be restored. Try again from the bin.`;
}
