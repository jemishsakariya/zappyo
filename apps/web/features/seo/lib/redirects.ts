import { notFound, permanentRedirect, redirect } from 'next/navigation';

import { resolveRedirect } from '@/services/redirects.service';

/*
 * Redirects for content the website cannot find (kyp/frontend/routing-and-rendering.md section 7, P4-FE-06). An old slug, a
 * merged category or an admin-made redirect answers with one hop to where the content is now; a path in
 * upper case goes to its lower-case form; anything else is a 404. Next.js answers `permanentRedirect` with
 * `308` and `redirect` with `307`: the permanent and temporary codes search engines treat as `301` and `302`.
 */

/** The step for a path with no page: a redirect, the lower-case path, or nothing (404). */
export type MissingPathStep =
  { kind: 'redirect'; toPath: string; permanent: boolean } | { kind: 'not-found' };

/** Decides what a missing path does. Kept apart from Next.js so it can be tested on its own. */
export async function stepForMissingPath(path: string): Promise<MissingPathStep> {
  const lowerCase = path.toLowerCase();
  const target = await resolveRedirect(path);
  if (target !== null && target.toPath !== lowerCase) {
    return { kind: 'redirect', toPath: target.toPath, permanent: target.statusCode === 301 };
  }
  if (lowerCase !== path) {
    return { kind: 'redirect', toPath: lowerCase, permanent: true };
  }
  return { kind: 'not-found' };
}

/**
 * Called where a content page finds nothing: redirects when the path has somewhere to go, else answers 404.
 * `path` is the page's own address built with `routes`, without the query.
 */
export async function redirectOrNotFound(path: string): Promise<never> {
  const step = await stepForMissingPath(path);
  if (step.kind === 'not-found') {
    notFound();
  }
  if (step.permanent) {
    permanentRedirect(step.toPath);
  }
  redirect(step.toPath);
}
