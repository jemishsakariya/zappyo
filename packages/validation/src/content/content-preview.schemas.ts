/**
 * Content preview tokens (P4-BE-07): the admin asks for one, the website sends it back to read a draft page or
 * post. The token is short-lived and is for one item only.
 */
import { z } from 'zod';

/** `POST /v1/admin/pages/{pageId}/preview-token` (and the blog post route). */
export const ContentPreviewTokenSchema = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime(),
});

/** The query of `/v1/preview/…`. */
export const ContentPreviewQuerySchema = z.object({
  token: z.string().min(1).max(2_000),
});

export type ContentPreviewToken = z.infer<typeof ContentPreviewTokenSchema>;
export type ContentPreviewQuery = z.infer<typeof ContentPreviewQuerySchema>;
