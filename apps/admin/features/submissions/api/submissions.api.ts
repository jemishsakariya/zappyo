import {
  AdminSubmissionListItemSchema,
  AdminSubmissionSchema,
  ConvertedSubmissionSchema,
  EmailPreviewSchema,
  PreviewTokenSchema,
  SubmissionFileDownloadSchema,
  type AdminSubmission,
  type AdminSubmissionListItem,
  type ConvertedSubmission,
  type EmailPreview,
  type ListSubmissionsQuery,
  type PreviewToken,
  type SubmissionEmailPreviewBody,
  type SubmissionFileDownload,
} from '@zappyo/validation';

import { ADMIN_API_BASE, apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the admin submission routes (kyp/backend/api-design.md, submissions; decision 0028
 * sections 5, 6 and 9). No React here: the hooks that cache them are in submissions.queries.ts.
 * `submissions.view` reads; `submissions.review` writes, downloads and previews; convert also needs
 * `games.create`. No answer carries a storage key or a token other than the preview's own address.
 */

function submissionPath(submissionId: string): string {
  return `/submissions/${encodeURIComponent(submissionId)}`;
}

function filePath(submissionId: string, fileId: string): string {
  return `${submissionPath(submissionId)}/files/${encodeURIComponent(fileId)}`;
}

/** `GET /submissions`: a page of the queue. */
export function listSubmissions(
  params: ListSubmissionsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminSubmissionListItem>> {
  return apiClient.list('/submissions', AdminSubmissionListItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /submissions/:id`: the developer, the fields, the files with their scans, reviews and history. */
export function getSubmission(
  submissionId: string,
  signal?: AbortSignal,
): Promise<AdminSubmission> {
  return apiClient.get(submissionPath(submissionId), AdminSubmissionSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * The address of a checked icon or screenshot: the API's re-encoded WebP copy, on the panel's own origin
 * (`img-src 'self'`), never the upload itself (decision 0028 section 9).
 */
export function submissionImageUrl(submissionId: string, fileId: string): string {
  return `${ADMIN_API_BASE}${filePath(submissionId, fileId)}/image`;
}

/** `GET …/files/:fileId/download`: a five-minute link that downloads a clean file. Audit logged. */
export function getSubmissionFileDownload(
  submissionId: string,
  fileId: string,
): Promise<SubmissionFileDownload> {
  return apiClient.get(`${filePath(submissionId, fileId)}/download`, SubmissionFileDownloadSchema);
}

/** `POST …/notes`: an internal note; answers the whole submission. */
export function addSubmissionNote(submissionId: string, message: string): Promise<AdminSubmission> {
  return apiClient.send('POST', `${submissionPath(submissionId)}/notes`, AdminSubmissionSchema, {
    body: { message },
  });
}

/** `POST …/email-preview`: the email a decision would send, rendered by the server's templates. */
export function previewDecisionEmail(
  submissionId: string,
  body: SubmissionEmailPreviewBody,
  signal?: AbortSignal,
): Promise<EmailPreview> {
  return apiClient.send(
    'POST',
    `${submissionPath(submissionId)}/email-preview`,
    EmailPreviewSchema,
    {
      body,
      ...(signal === undefined ? {} : { signal }),
    },
  );
}

/** `POST …/preview-token`: a 15-minute private address of the submitted game. */
export function createSubmissionPreviewToken(submissionId: string): Promise<PreviewToken> {
  return apiClient.send(
    'POST',
    `${submissionPath(submissionId)}/preview-token`,
    PreviewTokenSchema,
    {},
  );
}

/** A reviewer's decision, as the routes take it. */
export type SubmissionDecision =
  | { decision: 'REQUEST_CHANGES'; message: string }
  | { decision: 'APPROVE'; message: string }
  | { decision: 'REJECT'; reason: string };

/**
 * `POST …/request-changes`, `…/approve` or `…/reject`: moves the submission and emails the developer.
 * `409 SUBMISSION_STATUS_CHANGED` when the status no longer allows it (someone acted first).
 */
export function decideSubmission(
  submissionId: string,
  decision: SubmissionDecision,
): Promise<AdminSubmission> {
  const base = submissionPath(submissionId);
  switch (decision.decision) {
    case 'REQUEST_CHANGES':
      return apiClient.send('POST', `${base}/request-changes`, AdminSubmissionSchema, {
        body: { message: decision.message },
      });
    case 'APPROVE':
      return apiClient.send('POST', `${base}/approve`, AdminSubmissionSchema, {
        body: { message: decision.message },
      });
    case 'REJECT':
      return apiClient.send('POST', `${base}/reject`, AdminSubmissionSchema, {
        body: { reason: decision.reason },
      });
  }
}

/** `POST …/convert`: the `DRAFT` game made from an approved submission, with its first build queued. */
export function convertSubmission(submissionId: string): Promise<ConvertedSubmission> {
  return apiClient.send(
    'POST',
    `${submissionPath(submissionId)}/convert`,
    ConvertedSubmissionSchema,
    {},
  );
}
