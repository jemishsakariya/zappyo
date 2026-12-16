/**
 * Redirects (kyp/backend/api-design.md, seo; P4-BE-03): old paths of this site sent to their new paths.
 * Admins add their own; the API adds one when the slug of a published item changes or an item is merged.
 *
 * Paths are normalised before they are compared or stored: no host, query or fragment, lower case, single
 * slashes and no trailing slash, the same shape the website's URLs have (kyp/frontend/routing-and-rendering.md
 * section 8).
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';

export const REDIRECT_PATH_MAX_LENGTH = 500;
/** The redirect codes an admin may choose: permanent (the default) or temporary. */
export const REDIRECT_STATUS_CODES = [301, 302] as const;
export const REDIRECT_SOURCES = ['automatic', 'manual'] as const;

/** Characters a URL path may hold as typed (RFC 3986 `pchar` and `/`). */
const PATH_CHARACTERS = /^\/[a-z0-9\-._~%!$&'()*+,;=:@/]*$/;

/** The stored form of a path: lower case, one slash between parts, no trailing slash (except `/`). */
export function normalizeRedirectPath(path: string): string {
  const folded = path
    .trim()
    .toLowerCase()
    .replace(/\/{2,}/g, '/');
  return folded.length > 1 ? folded.replace(/\/+$/, '') : folded;
}

/** A path of this site: starts with one `/`, no host, query or fragment. Normalised. */
export const RedirectPathSchema = z
  .string()
  .trim()
  .min(1, 'Enter a path.')
  .max(REDIRECT_PATH_MAX_LENGTH)
  .refine((path) => path.startsWith('/') && !path.startsWith('//'), {
    message: 'Enter a path on this site that starts with /, not a full address.',
  })
  .refine((path) => !path.includes('?') && !path.includes('#'), {
    message: 'Leave out the part after ? or #.',
  })
  .transform(normalizeRedirectPath)
  .refine((path) => PATH_CHARACTERS.test(path), {
    message: 'The path has characters a web address cannot hold.',
  });

export const RedirectStatusCodeSchema = z.union([z.literal(301), z.literal(302)]);
export const RedirectSourceSchema = z.enum(REDIRECT_SOURCES);

export const AdminRedirectSchema = z.object({
  id: IdSchema,
  fromPath: z.string(),
  toPath: z.string(),
  statusCode: RedirectStatusCodeSchema,
  /** `automatic`: made by a slug change or a merge; `manual`: added by an admin. */
  source: RedirectSourceSchema,
  /** How many times the website asked for it (each answer is then cached by the website). */
  hitCount: z.number().int().min(0),
  lastHitAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const ListRedirectsQuerySchema = PaginationQuerySchema.extend({
  /** Part of either path. */
  q: z.string().trim().min(1).max(100).optional(),
  source: RedirectSourceSchema.optional(),
});

export const RedirectParamsSchema = z.object({ redirectId: IdSchema });

export const CreateRedirectBodySchema = z.strictObject({
  fromPath: RedirectPathSchema,
  toPath: RedirectPathSchema,
  statusCode: RedirectStatusCodeSchema.default(301),
});

/** Every field is sent: the form replaces the redirect. A manual edit makes an automatic redirect manual. */
export const UpdateRedirectBodySchema = z.strictObject({
  fromPath: RedirectPathSchema,
  toPath: RedirectPathSchema,
  statusCode: RedirectStatusCodeSchema,
  updatedAt: z.iso.datetime(),
});

/** `GET /v1/seo/redirects/resolve?path=`. */
export const ResolveRedirectQuerySchema = z.object({ path: RedirectPathSchema });

/** Where a path goes, or `null` when it has no redirect. The website asks only for a page it cannot find. */
export const RedirectResolutionSchema = z
  .object({ toPath: z.string(), statusCode: RedirectStatusCodeSchema })
  .nullable();

export type RedirectStatusCode = z.infer<typeof RedirectStatusCodeSchema>;
export type RedirectSource = z.infer<typeof RedirectSourceSchema>;
export type AdminRedirect = z.infer<typeof AdminRedirectSchema>;
export type ListRedirectsQuery = z.infer<typeof ListRedirectsQuerySchema>;
export type CreateRedirectBody = z.infer<typeof CreateRedirectBodySchema>;
export type UpdateRedirectBody = z.infer<typeof UpdateRedirectBodySchema>;
export type RedirectResolution = z.infer<typeof RedirectResolutionSchema>;
