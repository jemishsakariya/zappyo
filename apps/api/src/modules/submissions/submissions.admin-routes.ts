/**
 * The review routes, `/v1/admin/submissions…` (kyp/backend/api-design.md, submissions; decision 0028
 * sections 6 and 9). `submissions.view` reads; `submissions.review` writes, downloads and previews;
 * convert also needs `games.create` (checked by the service). Storage keys never reach the panel: images
 * come from `…/image`, downloads from a short signed URL.
 */
import {
  AddSubmissionNoteBodySchema,
  AdminSubmissionListItemSchema,
  AdminSubmissionSchema,
  ApproveSubmissionBodySchema,
  ConvertedSubmissionSchema,
  dataOf,
  EmailPreviewSchema,
  listOf,
  ListSubmissionsQuerySchema,
  PreviewTokenSchema,
  RejectSubmissionBodySchema,
  RequestSubmissionChangesBodySchema,
  SubmissionEmailPreviewBodySchema,
  SubmissionFileDownloadSchema,
  SubmissionFileParamsSchema,
  SubmissionParamsSchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { SubmissionReviewService } from './submission-review.service.js';

const TAGS = ['submissions'];
const VIEW = { permission: 'submissions.view' } as const;
const REVIEW = { permission: 'submissions.review' } as const;

export function registerSubmissionAdminRoutes(
  app: ZappyoApp,
  { service }: { service: SubmissionReviewService },
): void {
  app.get('/v1/admin/submissions', {
    config: VIEW,
    schema: {
      summary: 'The submission queue (oldest first by default)',
      tags: TAGS,
      querystring: ListSubmissionsQuerySchema,
      response: { 200: listOf(AdminSubmissionListItemSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.get('/v1/admin/submissions/:submissionId', {
    config: VIEW,
    schema: {
      summary: 'One submission: developer, fields, files with scan results, reviews and history',
      tags: TAGS,
      params: SubmissionParamsSchema,
      response: { 200: dataOf(AdminSubmissionSchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.submissionId) }),
  });

  app.get('/v1/admin/submissions/:submissionId/files/:fileId/image', {
    config: VIEW,
    schema: {
      summary: 'The checked WebP copy of an icon or screenshot',
      tags: TAGS,
      params: SubmissionFileParamsSchema,
    },
    handler: async (request, reply) => {
      const image = await service.image(request.params.submissionId, request.params.fileId);
      return reply
        .header('content-type', 'image/webp')
        .header('cache-control', 'private, no-store')
        .header('x-content-type-options', 'nosniff')
        .send(image);
    },
  });

  app.get('/v1/admin/submissions/:submissionId/files/:fileId/download', {
    config: REVIEW,
    schema: {
      summary: 'A five-minute link that downloads a checked file (audit logged)',
      tags: TAGS,
      params: SubmissionFileParamsSchema,
      response: { 200: dataOf(SubmissionFileDownloadSchema) },
    },
    handler: async (request, reply) =>
      reply.header('cache-control', 'private, no-store').send({
        data: await service.download(
          requireAdminSession(request),
          request.params.submissionId,
          request.params.fileId,
          requestContextOf(request),
        ),
      }),
  });

  app.post('/v1/admin/submissions/:submissionId/notes', {
    config: REVIEW,
    schema: {
      summary: 'Add an internal note',
      tags: TAGS,
      params: SubmissionParamsSchema,
      body: AddSubmissionNoteBodySchema,
      response: { 201: dataOf(AdminSubmissionSchema) },
    },
    handler: async (request, reply) =>
      reply.code(201).send({
        data: await service.addNote(
          requireAdminSession(request),
          request.params.submissionId,
          request.body,
        ),
      }),
  });

  app.post('/v1/admin/submissions/:submissionId/email-preview', {
    config: REVIEW,
    schema: {
      summary: 'The email a decision would send to the developer',
      tags: TAGS,
      params: SubmissionParamsSchema,
      body: SubmissionEmailPreviewBodySchema,
      response: { 200: dataOf(EmailPreviewSchema) },
    },
    handler: async (request) => ({
      data: await service.emailPreview(request.params.submissionId, request.body),
    }),
  });

  app.post('/v1/admin/submissions/:submissionId/preview-token', {
    config: REVIEW,
    schema: {
      summary: 'A 15-minute private preview of the submitted game',
      tags: TAGS,
      params: SubmissionParamsSchema,
      response: { 200: dataOf(PreviewTokenSchema) },
    },
    handler: async (request, reply) =>
      reply.header('cache-control', 'private, no-store').send({
        data: await service.createPreview(
          requireAdminSession(request),
          request.params.submissionId,
          requestContextOf(request),
        ),
      }),
  });

  app.post('/v1/admin/submissions/:submissionId/request-changes', {
    config: REVIEW,
    schema: {
      summary: 'Ask the developer for changes (emails them)',
      tags: TAGS,
      params: SubmissionParamsSchema,
      body: RequestSubmissionChangesBodySchema,
      response: { 200: dataOf(AdminSubmissionSchema) },
    },
    handler: async (request) => ({
      data: await service.requestChanges(
        requireAdminSession(request),
        request.params.submissionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/submissions/:submissionId/approve', {
    config: REVIEW,
    schema: {
      summary: 'Approve the submission (emails the developer; publishes nothing)',
      tags: TAGS,
      params: SubmissionParamsSchema,
      body: ApproveSubmissionBodySchema,
      response: { 200: dataOf(AdminSubmissionSchema) },
    },
    handler: async (request) => ({
      data: await service.approve(
        requireAdminSession(request),
        request.params.submissionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/submissions/:submissionId/reject', {
    config: REVIEW,
    schema: {
      summary: 'Reject the submission with a reason (emails the developer)',
      tags: TAGS,
      params: SubmissionParamsSchema,
      body: RejectSubmissionBodySchema,
      response: { 200: dataOf(AdminSubmissionSchema) },
    },
    handler: async (request) => ({
      data: await service.reject(
        requireAdminSession(request),
        request.params.submissionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/submissions/:submissionId/convert', {
    config: REVIEW,
    schema: {
      summary: 'Make a draft game from an approved submission (needs games.create too)',
      tags: TAGS,
      params: SubmissionParamsSchema,
      response: { 201: dataOf(ConvertedSubmissionSchema) },
    },
    handler: async (request, reply) =>
      reply.code(201).send({
        data: await service.convert(
          requireAdminSession(request),
          request.params.submissionId,
          requestContextOf(request),
        ),
      }),
  });
}
