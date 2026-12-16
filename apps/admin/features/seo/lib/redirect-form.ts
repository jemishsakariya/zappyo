import {
  normalizeRedirectPath,
  RedirectPathSchema,
  type AdminRedirect,
  type CreateRedirectBody,
  type RedirectStatusCode,
} from '@zappyo/validation';
import { z } from 'zod';

import { conflictAsFieldError } from '@/components/form/form-helpers';

/*
 * The redirect dialog's form (P4-AD-04): the old path, the new path and the kind of redirect. Paths are
 * normalised as the API stores them (lower case, no trailing slash), so the two are compared the same way.
 */

/** The kinds an admin may choose, as radio values. */
export const STATUS_CODE_OPTIONS = [
  {
    value: '301',
    label: 'Permanent (301)',
    hint: 'The page has moved for good. Search engines move its ranking to the new address.',
  },
  {
    value: '302',
    label: 'Temporary (302)',
    hint: 'The page is away for a while. Search engines keep the old address.',
  },
] as const;

/** "Permanent (301)" for the table. */
export function statusCodeLabel(statusCode: RedirectStatusCode): string {
  return statusCode === 301 ? 'Permanent (301)' : 'Temporary (302)';
}

export const RedirectFormSchema = z
  .object({
    fromPath: RedirectPathSchema,
    toPath: RedirectPathSchema,
    statusCode: z.enum(['301', '302']),
  })
  .refine((values) => values.fromPath !== values.toPath, {
    path: ['toPath'],
    message: 'Send it to another address than the one it starts from.',
  });

export type RedirectValues = z.input<typeof RedirectFormSchema>;
export type RedirectOutput = z.output<typeof RedirectFormSchema>;

export const EMPTY_REDIRECT: RedirectValues = { fromPath: '', toPath: '', statusCode: '301' };

export function redirectValuesOf(redirect: AdminRedirect): RedirectValues {
  return {
    fromPath: redirect.fromPath,
    toPath: redirect.toPath,
    statusCode: redirect.statusCode === 301 ? '301' : '302',
  };
}

export function redirectBodyOf(values: RedirectOutput): CreateRedirectBody {
  return {
    fromPath: values.fromPath,
    toPath: values.toPath,
    statusCode: values.statusCode === '301' ? 301 : 302,
  };
}

/**
 * The API's refusals that belong on one field: a target that leads back (`REDIRECT_LOOP`) on the new path;
 * an old path the public still sees (`REDIRECT_FROM_LIVE_PAGE`) or that another redirect starts at
 * (`ALREADY_EXISTS`) on the old path.
 */
export function redirectFieldError(error: unknown): unknown {
  const loop = conflictAsFieldError(error, 'toPath', 'REDIRECT_LOOP');
  const live = conflictAsFieldError(loop, 'fromPath', 'REDIRECT_FROM_LIVE_PAGE');
  return conflictAsFieldError(live, 'fromPath', 'ALREADY_EXISTS');
}

/**
 * Redirects never chain: when the typed target redirects on, the API stores the final target instead.
 * Returns that message, or `null` when the redirect was stored as typed.
 */
export function chainNoticeOf(typedToPath: string, saved: AdminRedirect): string | null {
  const typed = normalizeRedirectPath(typedToPath);
  if (typed === saved.toPath) {
    return null;
  }
  return `${typed} already redirects to ${saved.toPath}, so the redirect from ${saved.fromPath} goes straight to ${saved.toPath}. Redirects never chain.`;
}
