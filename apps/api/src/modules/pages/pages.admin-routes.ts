/**
 * CMS page routes, `/v1/admin/pages…` (kyp/backend/api-design.md, pages; P4-BE-06). HTTP only: the rules are
 * in the service. Every route needs `pages.manage`, the permission that deletes a page, so the bin (the list
 * with `deleted=only`) and restore need it too (P8-BE-15).
 */
import {
  AdminPageSchema,
  AdminPageSummarySchema,
  ContentPreviewTokenSchema,
  CreatePageBodySchema,
  dataOf,
  listOf,
  ListPageRevisionsQuerySchema,
  ListPagesQuerySchema,
  PageActionBodySchema,
  PageParamsSchema,
  PageRevisionParamsSchema,
  PageRevisionSchema,
  PageRevisionSummarySchema,
  PublishPageBodySchema,
  SchedulePageBodySchema,
  UpdatePageBodySchema,
} from '@zappyo/validation';

import { requireAdminSession, requireAnyPermission } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { PagesService } from './pages.service.js';

const TAGS = ['pages'];
const PERMISSION = 'pages.manage';

export function registerPagesAdminRoutes(
  app: ZappyoApp,
  { service }: { service: PagesService },
): void {
  app.get('/v1/admin/pages', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List and search CMS pages (`deleted=only`: the bin)',
      tags: TAGS,
      querystring: ListPagesQuerySchema,
      response: { 200: listOf(AdminPageSummarySchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.post('/v1/admin/pages', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a draft page',
      tags: TAGS,
      body: CreatePageBodySchema,
      response: { 201: dataOf(AdminPageSchema) },
    },
    handler: async (request, reply) => {
      const page = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: page });
    },
  });

  // An SEO Manager reads the page to see it beside its SEO card, read only (decision 0025 point 3).
  app.get('/v1/admin/pages/:pageId', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'One page with its content (pages.manage or seo.manage)',
      tags: TAGS,
      params: PageParamsSchema,
      response: { 200: dataOf(AdminPageSchema) },
    },
    handler: async (request) => {
      requireAnyPermission(request, [PERMISSION, 'seo.manage']);
      return { data: await service.get(request.params.pageId) };
    },
  });

  app.patch('/v1/admin/pages/:pageId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a page; saves a revision',
      tags: TAGS,
      params: PageParamsSchema,
      body: UpdatePageBodySchema,
      response: { 200: dataOf(AdminPageSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.pageId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/pages/:pageId/publish', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Publish a page now',
      tags: TAGS,
      params: PageParamsSchema,
      body: PublishPageBodySchema,
      response: { 200: dataOf(AdminPageSchema) },
    },
    handler: async (request) => ({
      data: await service.publish(
        requireAdminSession(request),
        request.params.pageId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/pages/:pageId/schedule', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Publish a page at a set time',
      tags: TAGS,
      params: PageParamsSchema,
      body: SchedulePageBodySchema,
      response: { 200: dataOf(AdminPageSchema) },
    },
    handler: async (request) => ({
      data: await service.schedule(
        requireAdminSession(request),
        request.params.pageId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/pages/:pageId/unpublish', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Take a page off the website',
      tags: TAGS,
      params: PageParamsSchema,
      body: PageActionBodySchema,
      response: { 200: dataOf(AdminPageSchema) },
    },
    handler: async (request) => ({
      data: await service.unpublish(
        requireAdminSession(request),
        request.params.pageId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/pages/:pageId/revisions', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'The revisions of a page, newest first',
      tags: TAGS,
      params: PageParamsSchema,
      querystring: ListPageRevisionsQuerySchema,
      response: { 200: listOf(PageRevisionSummarySchema) },
    },
    handler: async (request) => service.listRevisions(request.params.pageId, request.query),
  });

  app.get('/v1/admin/pages/:pageId/revisions/:revisionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One revision of a page with its content',
      tags: TAGS,
      params: PageRevisionParamsSchema,
      response: { 200: dataOf(PageRevisionSchema) },
    },
    handler: async (request) => ({
      data: await service.getRevision(request.params.pageId, request.params.revisionId),
    }),
  });

  app.post('/v1/admin/pages/:pageId/revisions/:revisionId/restore', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Make an older revision the page content again',
      tags: TAGS,
      params: PageRevisionParamsSchema,
      body: PageActionBodySchema,
      response: { 200: dataOf(AdminPageSchema) },
    },
    handler: async (request) => ({
      data: await service.restoreRevision(
        requireAdminSession(request),
        request.params.pageId,
        request.params.revisionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/pages/:pageId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Move a page to the bin',
      tags: TAGS,
      params: PageParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.pageId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.post('/v1/admin/pages/:pageId/restore', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Bring a page back from the bin as a draft',
      tags: TAGS,
      params: PageParamsSchema,
      response: { 200: dataOf(AdminPageSchema) },
    },
    handler: async (request) => ({
      data: await service.restore(
        requireAdminSession(request),
        request.params.pageId,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/pages/:pageId/preview-token', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'A short-lived token to preview the page on the website',
      tags: TAGS,
      params: PageParamsSchema,
      response: { 200: dataOf(ContentPreviewTokenSchema) },
    },
    handler: async (request, reply) => {
      const token = await service.issuePreviewToken(
        requireAdminSession(request),
        request.params.pageId,
        requestContextOf(request),
      );
      return reply.header('cache-control', 'no-store').send({ data: token });
    },
  });
}
