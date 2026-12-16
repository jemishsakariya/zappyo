import { createSlug } from '@zappyo/utilities';

import { conflictAsFieldError } from '@/components/form';
import { ApiError, isApiError } from '@/services/api-error';

/*
 * Rules shared by the blog categories, tags and authors screens (P4-AD-13).
 */

/** "1 post", "12 posts". */
export function postsText(count: number): string {
  return `${String(count)} ${count === 1 ? 'post' : 'posts'}`;
}

/**
 * A taken slug (`409 SLUG_TAKEN`) on the field the admin can fix: on the name while the slug still follows
 * it (a duplicate name), else on the slug. Any other error is left as it is.
 */
export function slugConflictOnField(
  error: unknown,
  values: { name: string; slug: string },
  what: string,
): unknown {
  if (!isApiError(error, 'SLUG_TAKEN')) {
    return error;
  }
  if (values.slug !== createSlug(values.name)) {
    return conflictAsFieldError(error, 'slug', 'SLUG_TAKEN');
  }
  const message = `Another ${what} already has this name. Choose another name.`;
  return new ApiError({
    status: error.status,
    code: 'VALIDATION_ERROR',
    message,
    requestId: error.requestId,
    details: [{ path: 'body.name', message }],
  });
}

/**
 * Why a category or author cannot be deleted yet, or `null` when it can: "3 posts use this category. Move
 * them to another category first."
 */
export function blockedDeleteText(postsCount: number, kind: 'category' | 'author'): string | null {
  if (postsCount === 0) {
    return null;
  }
  const posts = postsText(postsCount);
  const verb = postsCount === 1 ? 'is' : 'are';
  return kind === 'category'
    ? `${posts} ${postsCount === 1 ? 'uses' : 'use'} this category. Move ${postsCount === 1 ? 'it' : 'them'} to another category first, then delete it.`
    : `${posts} ${verb} written by this author. Choose another author for ${postsCount === 1 ? 'it' : 'them'} first, then delete it.`;
}
