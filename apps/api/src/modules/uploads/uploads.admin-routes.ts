/**
 * Upload session routes, `/v1/admin/upload-sessions…`, and the upload limits (kyp/backend/api-design.md,
 * uploads). HTTP only: the rules are in the service. The permission depends on the upload's purpose
 * (`builds.upload` or `media.manage`), so the routes ask for a full session and the service checks it.
 */
import {
  CompletedUploadSchema,
  CompleteUploadSessionBodySchema,
  CreateUploadSessionBodySchema,
  dataOf,
  SignedUploadUrlsSchema,
  SignUploadPartsBodySchema,
  UploadSessionDetailSchema,
  UploadSessionParamsSchema,
  UploadLimitsSchema,
  UploadSessionSchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { UploadsService } from './uploads.service.js';

const TAGS = ['uploads'];

export function registerUploadsRoutes(
  app: ZappyoApp,
  { service }: { service: UploadsService },
): void {
  app.get('/v1/admin/upload-limits', {
    config: { permission: 'authenticated' },
    schema: {
      summary:
        'The upload limits, shown before a file is chosen (needs builds.upload or media.manage)',
      tags: TAGS,
      response: { 200: dataOf(UploadLimitsSchema) },
    },
    handler: async (request) => ({
      data: await service.limits(requireAdminSession(request)),
    }),
  });

  app.post('/v1/admin/upload-sessions', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'Open an upload session (needs builds.upload or media.manage, by purpose)',
      tags: TAGS,
      body: CreateUploadSessionBodySchema,
      response: { 201: dataOf(UploadSessionSchema) },
    },
    handler: async (request, reply) => {
      const session = await service.create(requireAdminSession(request), request.body);
      return reply.code(201).send({ data: session });
    },
  });

  app.get('/v1/admin/upload-sessions/:uploadSessionId', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'Status and the parts that already arrived, to resume',
      tags: TAGS,
      params: UploadSessionParamsSchema,
      response: { 200: dataOf(UploadSessionDetailSchema) },
    },
    handler: async (request) => ({
      data: await service.get(requireAdminSession(request), request.params.uploadSessionId),
    }),
  });

  app.post('/v1/admin/upload-sessions/:uploadSessionId/parts', {
    // `upload-sign` (kyp/backend/security.md section 2): a stolen session cannot sign URLs without end.
    config: { permission: 'authenticated', rateLimit: 'upload-sign' },
    schema: {
      summary: 'Signed upload URLs for the requested parts',
      tags: TAGS,
      params: UploadSessionParamsSchema,
      body: SignUploadPartsBodySchema,
      response: { 200: SignedUploadUrlsSchema },
    },
    handler: async (request) => ({
      data: await service.signParts(
        requireAdminSession(request),
        request.params.uploadSessionId,
        request.body,
      ),
    }),
  });

  app.post('/v1/admin/upload-sessions/:uploadSessionId/complete', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'Finish the upload, check its size and queue its processing',
      tags: TAGS,
      params: UploadSessionParamsSchema,
      body: CompleteUploadSessionBodySchema,
      response: { 202: dataOf(CompletedUploadSchema) },
    },
    handler: async (request, reply) => {
      const completed = await service.complete(
        requireAdminSession(request),
        request.params.uploadSessionId,
        request.body,
        requestContextOf(request),
      );
      return reply.code(202).send({ data: completed });
    },
  });

  app.delete('/v1/admin/upload-sessions/:uploadSessionId', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'Cancel the upload and delete what arrived',
      tags: TAGS,
      params: UploadSessionParamsSchema,
    },
    handler: async (request, reply) => {
      await service.abort(requireAdminSession(request), request.params.uploadSessionId);
      return reply.code(204).send();
    },
  });
}
