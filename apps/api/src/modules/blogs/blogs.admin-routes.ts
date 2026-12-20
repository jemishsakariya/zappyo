/**
 * Blog post routes, `/v1/admin/blog/posts…` (kyp/backend/api-design.md, blogs; P4-BE-08). HTTP only: the rules
 * are in the service. Every route needs `blog.manage`, the permission that deletes a post, so the bin (the list
 * with `deleted=only`) and restore need it too (P8-BE-15).
 */
import {
  AdminBlogPostSchema,
  AdminBlogPostSummarySchema,
  BlogPostParamsSchema,
  BlogPostRevisionParamsSchema,
  ContentActionBodySchema,
  ContentPreviewTokenSchema,
  ContentRevisionSchema,
  ContentRevisionSummarySchema,
  CreateBlogPostBodySchema,
  dataOf,
  listOf,
  ListBlogPostsQuerySchema,
  ListContentRevisionsQuerySchema,
  ScheduleContentBodySchema,
  UpdateBlogPostBodySchema,
} from '@zappyo/validation';

import { requireAdminSession, requireAnyPermission } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { BlogPostsService } from './blogs.service.js';

const TAGS = ['blogs'];
const PERMISSION = 'blog.manage';

export function registerBlogPostsAdminRoutes(
  app: ZappyoApp,
  { service }: { service: BlogPostsService },
): void {
  app.get('/v1/admin/blog/posts', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List and search blog posts (`deleted=only`: the bin)',
      tags: TAGS,
      querystring: ListBlogPostsQuerySchema,
      response: { 200: listOf(AdminBlogPostSummarySchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.post('/v1/admin/blog/posts', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a draft post',
      tags: TAGS,
      body: CreateBlogPostBodySchema,
      response: { 201: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request, reply) => {
      const post = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: post });
    },
  });

  // An SEO Manager reads the post to see it beside its SEO card, read only (decision 0025 point 3).
  app.get('/v1/admin/blog/posts/:postId', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'One post with its content (blog.manage or seo.manage)',
      tags: TAGS,
      params: BlogPostParamsSchema,
      response: { 200: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request) => {
      requireAnyPermission(request, [PERMISSION, 'seo.manage']);
      return { data: await service.get(request.params.postId) };
    },
  });

  app.patch('/v1/admin/blog/posts/:postId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a post; saves a revision',
      tags: TAGS,
      params: BlogPostParamsSchema,
      body: UpdateBlogPostBodySchema,
      response: { 200: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.postId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/blog/posts/:postId/publish', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Publish a post now',
      tags: TAGS,
      params: BlogPostParamsSchema,
      body: ContentActionBodySchema,
      response: { 200: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request) => ({
      data: await service.publish(
        requireAdminSession(request),
        request.params.postId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/blog/posts/:postId/schedule', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Publish a post at a set time',
      tags: TAGS,
      params: BlogPostParamsSchema,
      body: ScheduleContentBodySchema,
      response: { 200: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request) => ({
      data: await service.schedule(
        requireAdminSession(request),
        request.params.postId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/blog/posts/:postId/unpublish', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Take a post off the website',
      tags: TAGS,
      params: BlogPostParamsSchema,
      body: ContentActionBodySchema,
      response: { 200: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request) => ({
      data: await service.unpublish(
        requireAdminSession(request),
        request.params.postId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/blog/posts/:postId/revisions', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'The revisions of a post, newest first',
      tags: TAGS,
      params: BlogPostParamsSchema,
      querystring: ListContentRevisionsQuerySchema,
      response: { 200: listOf(ContentRevisionSummarySchema) },
    },
    handler: async (request) => service.listRevisions(request.params.postId, request.query),
  });

  app.get('/v1/admin/blog/posts/:postId/revisions/:revisionId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One revision of a post with its content',
      tags: TAGS,
      params: BlogPostRevisionParamsSchema,
      response: { 200: dataOf(ContentRevisionSchema) },
    },
    handler: async (request) => ({
      data: await service.getRevision(request.params.postId, request.params.revisionId),
    }),
  });

  app.post('/v1/admin/blog/posts/:postId/revisions/:revisionId/restore', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Make an older revision the post content again',
      tags: TAGS,
      params: BlogPostRevisionParamsSchema,
      body: ContentActionBodySchema,
      response: { 200: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request) => ({
      data: await service.restoreRevision(
        requireAdminSession(request),
        request.params.postId,
        request.params.revisionId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/blog/posts/:postId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Move a post to the bin',
      tags: TAGS,
      params: BlogPostParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.postId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.post('/v1/admin/blog/posts/:postId/restore', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Bring a post back from the bin as a draft',
      tags: TAGS,
      params: BlogPostParamsSchema,
      response: { 200: dataOf(AdminBlogPostSchema) },
    },
    handler: async (request) => ({
      data: await service.restore(
        requireAdminSession(request),
        request.params.postId,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/blog/posts/:postId/preview-token', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'A short-lived token to preview the post on the website',
      tags: TAGS,
      params: BlogPostParamsSchema,
      response: { 200: dataOf(ContentPreviewTokenSchema) },
    },
    handler: async (request, reply) => {
      const token = await service.issuePreviewToken(
        requireAdminSession(request),
        request.params.postId,
        requestContextOf(request),
      );
      return reply.header('cache-control', 'no-store').send({ data: token });
    },
  });
}
