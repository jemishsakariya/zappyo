import {
  CreateFaqGroupBodySchema,
  FaqScopeSchema,
  type AdminFaqGroup,
  type UpdateFaqGroupBody,
} from '@zappyo/validation';
import { z } from 'zod';

import type { NewFaqGroupBody } from '../api/faqs.api';

/*
 * The form of one FAQ group (P4-AD-14). A new group chooses where it shows: the site FAQ, the developer
 * pages, or one game or category, picked by name. Once saved, its place never changes; its title, whether
 * the website shows it and its order among the groups of the same place do.
 */

export const GroupFormSchema = z
  .object({
    scope: FaqScopeSchema,
    game: z.object({ id: z.string(), title: z.string() }).nullable(),
    categoryId: z.string().nullable(),
    title: CreateFaqGroupBodySchema.shape.title,
    isVisible: z.boolean(),
    sortOrder: z
      .number('Enter a whole number from 0 to 10,000.')
      .int('Enter a whole number from 0 to 10,000.')
      .min(0, 'Enter a whole number from 0 to 10,000.')
      .max(10_000, 'Enter a whole number from 0 to 10,000.'),
  })
  .superRefine((values, context) => {
    if (values.scope === 'GAME' && values.game === null) {
      context.addIssue({ code: 'custom', path: ['game'], message: 'Choose a game.' });
    }
    if (values.scope === 'CATEGORY' && values.categoryId === null) {
      context.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose a category.' });
    }
  });

/** The game or category whose editor holds the FAQ section: its new groups belong to it (P4-AD-15). */
export type FaqOwner = { scope: 'GAME' | 'CATEGORY'; id: string; name: string };

export type GroupFormValues = z.input<typeof GroupFormSchema>;
export type GroupFormOutput = z.output<typeof GroupFormSchema>;

/** The form's values: the group as saved, or a new site group, or a new group of the owner. */
export function groupValuesOf(
  group: AdminFaqGroup | null,
  owner: FaqOwner | undefined = undefined,
): GroupFormValues {
  if (group === null && owner !== undefined) {
    return {
      scope: owner.scope,
      game: owner.scope === 'GAME' ? { id: owner.id, title: owner.name } : null,
      categoryId: owner.scope === 'CATEGORY' ? owner.id : null,
      title: '',
      isVisible: true,
      sortOrder: 0,
    };
  }
  if (group === null) {
    return {
      scope: 'GLOBAL',
      game: null,
      categoryId: null,
      title: '',
      isVisible: true,
      sortOrder: 0,
    };
  }
  return {
    scope: group.scope,
    game:
      group.gameId === null ? null : { id: group.gameId, title: group.ownerName ?? 'Deleted game' },
    categoryId: group.categoryId,
    title: group.title,
    isVisible: group.isVisible,
    sortOrder: group.sortOrder,
  };
}

/** The body of `POST /faq-groups`: the game or category only for its own scope. */
export function newGroupBody(values: GroupFormOutput): NewFaqGroupBody {
  const body: NewFaqGroupBody = {
    scope: values.scope,
    title: values.title,
    isVisible: values.isVisible,
  };
  if (values.scope === 'GAME' && values.game !== null) {
    body.gameId = values.game.id;
  }
  if (values.scope === 'CATEGORY' && values.categoryId !== null) {
    body.categoryId = values.categoryId;
  }
  return body;
}

/** The body of `PATCH /faq-groups/:id` with only what changed, or `null` when nothing did. */
export function groupChanges(
  group: AdminFaqGroup,
  values: GroupFormOutput,
): UpdateFaqGroupBody | null {
  const body: UpdateFaqGroupBody = { updatedAt: group.updatedAt };
  let changed = false;
  if (values.title !== group.title) {
    body.title = values.title;
    changed = true;
  }
  if (values.isVisible !== group.isVisible) {
    body.isVisible = values.isVisible;
    changed = true;
  }
  if (values.sortOrder !== group.sortOrder) {
    body.sortOrder = values.sortOrder;
    changed = true;
  }
  return changed ? body : null;
}
