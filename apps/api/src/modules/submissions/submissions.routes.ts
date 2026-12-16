/**
 * The public submission routes, `/v1/submissions…` (kyp/backend/api-design.md, submissions; decision
 * 0028). The developer has no account: the upload routes take the `UPLOAD` token in the
 * `x-submission-token` header, the others take their token in the body, never in the address.
 *
 * Create has its own rate limit, the bot check and an `Idempotency-Key`; resend has `email-resend` and the
 * bot check; the upload routes share `submission-upload`; the status routes share `submission-status`.
 */
import {
  CompletedSubmissionUploadSchema,
  CompleteSubmissionUploadBodySchema,
  CreatedSubmissionSchema,
  CreateSubmissionBodySchema,
  CreateSubmissionUploadBodySchema,
  dataOf,
  PublicSubmissionStatusSchema,
  ResendSubmissionVerificationBodySchema,
  SignedUploadUrlsSchema,
  SignSubmissionUploadPartsBodySchema,
  SUBMISSION_TOKEN_HEADER,
  SubmissionFileParamsSchema,
  SubmissionParamsSchema,
  SubmissionsConfigSchema,
  SubmissionStatusResultSchema,
  SubmissionStatusTokenBodySchema,
  SubmissionTokenHeadersSchema,
  SubmissionUploadSessionDetailSchema,
  SubmissionUploadSessionParamsSchema,
  SubmissionUploadSessionSchema,
  SubmissionUploadTokenSchema,
  VerificationResentSchema,
  VerifiedSubmissionSchema,
  VerifySubmissionEmailBodySchema,
} from '@zappyo/validation';
import type { FastifyRequest } from 'fastify';

import { ValidationError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { IDEMPOTENCY_HEADER } from '../../common/http/idempotency.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { SubmissionUploadsService } from './submission-uploads.service.js';
import type { SubmissionsService } from './submissions.service.js';

const TAGS = ['submissions'];
const UPLOAD = { rateLimit: 'submission-upload' } as const;

/** The upload token from `x-submission-token` (the header schema has checked it). */
function uploadTokenOf(request: FastifyRequest): string {
  const value = request.headers[SUBMISSION_TOKEN_HEADER];
  return typeof value === 'string' ? value : '';
}

export function registerPublicSubmissionRoutes(
  app: ZappyoApp,
  { service, uploads }: { service: SubmissionsService; uploads: SubmissionUploadsService },
): void {
  app.get('/v1/submissions/config', {
    schema: {
      summary: 'Whether submissions are open, the terms version and the file limits',
      tags: TAGS,
      response: { 200: dataOf(SubmissionsConfigSchema) },
    },
    handler: async (_request, reply) =>
      reply.header('cache-control', 'no-store').send({ data: await service.config() }),
  });

  app.post('/v1/submissions', {
    config: { rateLimit: 'submission-create', botCheck: true, idempotency: true },
    schema: {
      summary: 'Submit a game (needs an Idempotency-Key header and a bot-check token)',
      tags: TAGS,
      body: CreateSubmissionBodySchema,
      response: { 201: dataOf(CreatedSubmissionSchema) },
    },
    handler: async (request, reply) => {
      const key = request.headers[IDEMPOTENCY_HEADER];
      if (typeof key !== 'string') {
        throw new ValidationError('VALIDATION_ERROR', 'Send an Idempotency-Key header.');
      }
      const created = await service.create(request.body, key, requestContextOf(request));
      return reply.code(201).header('cache-control', 'no-store').send({ data: created });
    },
  });

  app.post('/v1/submissions/verify-email', {
    config: { rateLimit: 'submission-status' },
    schema: {
      summary: 'Confirm the developer’s email with the emailed link’s token',
      tags: TAGS,
      body: VerifySubmissionEmailBodySchema,
      response: { 200: dataOf(VerifiedSubmissionSchema) },
    },
    handler: async (request, reply) =>
      reply
        .header('cache-control', 'no-store')
        .send({ data: await service.verifyEmail(request.body.token, requestContextOf(request)) }),
  });

  app.post('/v1/submissions/resend-verification', {
    config: { rateLimit: 'email-resend', botCheck: true },
    schema: {
      summary: 'Send the verification email again (by an old link’s token, or the upload token)',
      tags: TAGS,
      body: ResendSubmissionVerificationBodySchema,
      response: { 202: dataOf(VerificationResentSchema) },
    },
    handler: async (request, reply) => {
      await service.resendVerification(request.body, requestContextOf(request));
      return reply
        .code(202)
        .header('cache-control', 'no-store')
        .send({ data: { sent: true } });
    },
  });

  app.post('/v1/submissions/status', {
    config: { rateLimit: 'submission-status' },
    schema: {
      summary: 'Where a submission stands, with the emailed status token',
      tags: TAGS,
      body: SubmissionStatusTokenBodySchema,
      response: { 200: dataOf(PublicSubmissionStatusSchema) },
    },
    handler: async (request, reply) =>
      reply
        .header('cache-control', 'no-store')
        .send({ data: await service.status(request.body.token) }),
  });

  app.post('/v1/submissions/status/upload-token', {
    config: { rateLimit: 'submission-status' },
    schema: {
      summary: 'A new upload token while changes are requested',
      tags: TAGS,
      body: SubmissionStatusTokenBodySchema,
      response: { 200: dataOf(SubmissionUploadTokenSchema) },
    },
    handler: async (request, reply) =>
      reply
        .header('cache-control', 'no-store')
        .send({ data: await service.newUploadToken(request.body.token) }),
  });

  // ── Uploads, with the upload token ──────────────────────────────────────────────────────────────────

  app.post('/v1/submissions/:submissionId/upload-sessions', {
    config: UPLOAD,
    schema: {
      summary: 'Start uploading one file of the submission (game ZIP, icon or screenshot)',
      tags: TAGS,
      params: SubmissionParamsSchema,
      headers: SubmissionTokenHeadersSchema,
      body: CreateSubmissionUploadBodySchema,
      response: { 201: dataOf(SubmissionUploadSessionSchema) },
    },
    handler: async (request, reply) => {
      const submission = await service.authorizeUpload(
        request.params.submissionId,
        uploadTokenOf(request),
      );
      return reply
        .code(201)
        .header('cache-control', 'no-store')
        .send({ data: await uploads.open(submission, request.body) });
    },
  });

  app.get('/v1/submissions/:submissionId/upload-sessions/:uploadSessionId', {
    config: UPLOAD,
    schema: {
      summary: 'An upload and the parts that already arrived, to resume',
      tags: TAGS,
      params: SubmissionUploadSessionParamsSchema,
      headers: SubmissionTokenHeadersSchema,
      response: { 200: dataOf(SubmissionUploadSessionDetailSchema) },
    },
    handler: async (request, reply) => {
      const submission = await service.authorizeUpload(
        request.params.submissionId,
        uploadTokenOf(request),
      );
      return reply
        .header('cache-control', 'no-store')
        .send({ data: await uploads.get(submission, request.params.uploadSessionId) });
    },
  });

  app.delete('/v1/submissions/:submissionId/upload-sessions/:uploadSessionId', {
    config: UPLOAD,
    schema: {
      summary: 'Cancel an upload and delete what arrived',
      tags: TAGS,
      params: SubmissionUploadSessionParamsSchema,
      headers: SubmissionTokenHeadersSchema,
    },
    handler: async (request, reply) => {
      const submission = await service.authorizeUpload(
        request.params.submissionId,
        uploadTokenOf(request),
      );
      await uploads.abort(submission, request.params.uploadSessionId);
      return reply.code(204).send();
    },
  });

  app.post('/v1/submissions/:submissionId/upload-sessions/:uploadSessionId/parts', {
    config: UPLOAD,
    schema: {
      summary: 'Signed upload URLs for the requested parts',
      tags: TAGS,
      params: SubmissionUploadSessionParamsSchema,
      headers: SubmissionTokenHeadersSchema,
      body: SignSubmissionUploadPartsBodySchema,
      response: { 200: SignedUploadUrlsSchema },
    },
    handler: async (request, reply) => {
      const submission = await service.authorizeUpload(
        request.params.submissionId,
        uploadTokenOf(request),
      );
      return reply.header('cache-control', 'no-store').send({
        data: await uploads.signParts(submission, request.params.uploadSessionId, request.body),
      });
    },
  });

  app.post('/v1/submissions/:submissionId/upload-sessions/:uploadSessionId/complete', {
    config: UPLOAD,
    schema: {
      summary: 'Finish an upload: the file becomes part of the submission',
      tags: TAGS,
      params: SubmissionUploadSessionParamsSchema,
      headers: SubmissionTokenHeadersSchema,
      body: CompleteSubmissionUploadBodySchema,
      response: { 200: dataOf(CompletedSubmissionUploadSchema) },
    },
    handler: async (request, reply) => {
      const submission = await service.authorizeUpload(
        request.params.submissionId,
        uploadTokenOf(request),
      );
      return reply.header('cache-control', 'no-store').send({
        data: await uploads.complete(submission, request.params.uploadSessionId, request.body),
      });
    },
  });

  app.delete('/v1/submissions/:submissionId/files/:fileId', {
    config: UPLOAD,
    schema: {
      summary: 'Remove an uploaded file while the submission still takes files',
      tags: TAGS,
      params: SubmissionFileParamsSchema,
      headers: SubmissionTokenHeadersSchema,
    },
    handler: async (request, reply) => {
      const submission = await service.authorizeUpload(
        request.params.submissionId,
        uploadTokenOf(request),
      );
      await uploads.removeFile(submission, request.params.fileId);
      return reply.code(204).send();
    },
  });

  app.post('/v1/submissions/:submissionId/uploads-finished', {
    config: UPLOAD,
    schema: {
      summary: 'Every file is uploaded: check them and start the scan once the email is confirmed',
      tags: TAGS,
      params: SubmissionParamsSchema,
      headers: SubmissionTokenHeadersSchema,
      response: { 200: dataOf(SubmissionStatusResultSchema) },
    },
    handler: async (request, reply) =>
      reply.header('cache-control', 'no-store').send({
        data: await service.uploadsFinished(
          request.params.submissionId,
          uploadTokenOf(request),
          requestContextOf(request),
        ),
      }),
  });
}
