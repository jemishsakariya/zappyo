import { FAQ_SCOPES, publicPaths, type AdminFaqGroup, type FaqScope } from '@zappyo/validation';

/*
 * Words for the FAQ scopes (P4-AD-14; kyp/adminpanel/screens.md, faqs). A scope says where a group shows:
 * the site FAQ page, the developer pages, one game's page or one category's page.
 */

const SCOPE_LABELS: Record<FaqScope, string> = {
  GLOBAL: 'Site FAQ',
  DEVELOPER: 'Developer FAQ',
  GAME: 'Game FAQ',
  CATEGORY: 'Category FAQ',
};

const SCOPE_HINTS: Record<FaqScope, string> = {
  GLOBAL: `Shown on the website’s FAQ page (${publicPaths.faq()}).`,
  DEVELOPER: 'Shown on the pages for game developers.',
  GAME: 'Shown on one game’s page.',
  CATEGORY: 'Shown on one category’s page.',
};

export function scopeLabel(scope: FaqScope): string {
  return SCOPE_LABELS[scope];
}

export function scopeHint(scope: FaqScope): string {
  return SCOPE_HINTS[scope];
}

/** The scope filter's choices, in the API's order. */
export const SCOPE_OPTIONS = FAQ_SCOPES.map((scope) => ({
  value: scope,
  label: scopeLabel(scope),
}));

/** Where a group shows, in a few words: "Site FAQ", "Game FAQ · Pixel Racer". */
export function groupPlace(group: Pick<AdminFaqGroup, 'scope' | 'ownerName'>): string {
  const label = scopeLabel(group.scope);
  if (group.scope === 'GAME' || group.scope === 'CATEGORY') {
    return `${label} · ${group.ownerName ?? 'deleted'}`;
  }
  return label;
}
