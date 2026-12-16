/**
 * Blog category, tag and author routes, `/v1/admin/blog/{categories,tags,authors}…` (kyp/backend/api-design.md,
 * blogs; P4-BE-08). HTTP only: the rules are in the service. Every route needs `blog.manage`.
 */
import {
  AdminBlogAuthorSchema,
  AdminBlogCategorySchema,
  AdminBlogTagSchema,
  BlogAuthorParamsSchema,
  BlogCategoryParamsSchema,
  BlogTagParamsSchema,
  CreateBlogAuthorBodySchema,
  CreateBlogCategoryBodySchema,
  CreateBlogTagBodySchema,
  dataOf,
  listOf,
  ListBlogTaxonomyQuerySchema,
  UpdateBlogAuthorBodySchema,
  UpdateBlogCategoryBodySchema,
  UpdateBlogTagBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { BlogTaxonomyService } from './blog-taxonomy.service.js';

const TAGS = ['blogs'];
const PERMISSION = 'blog.manage';

export function registerBlogTaxonomyAdminRoutes(
  app: ZappyoApp,
  { service }: { service: BlogTaxonomyService },
): void {
  // Categories ------------------------------------------------------------------------------------------

  app.get('/v1/admin/blog/categories', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List blog categories',
      tags: TAGS,
      querystring: ListBlogTaxonomyQuerySchema,
      response: { 200: listOf(AdminBlogCategorySchema) },
    },
    handler: async (request) => service.listCategories(request.query),
  });

  app.post('/v1/admin/blog/categories', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a blog category',
      tags: TAGS,
      body: CreateBlogCategoryBodySchema,
      response: { 201: dataOf(AdminBlogCategorySchema) },
    },
    handler: async (request, reply) => {
      const category = await service.createCategory(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: category });
    },
  });

  app.patch('/v1/admin/blog/categories/:blogCategoryId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a blog category',
      tags: TAGS,
      params: BlogCategoryParamsSchema,
      body: UpdateBlogCategoryBodySchema,
      response: { 200: dataOf(AdminBlogCategorySchema) },
    },
    handler: async (request) => ({
      data: await service.updateCategory(
        requireAdminSession(request),
        request.params.blogCategoryId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/blog/categories/:blogCategoryId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a blog category that no post uses',
      tags: TAGS,
      params: BlogCategoryParamsSchema,
    },
    handler: async (request, reply) => {
      await service.removeCategory(
        requireAdminSession(request),
        request.params.blogCategoryId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  // Tags ------------------------------------------------------------------------------------------------

  app.get('/v1/admin/blog/tags', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List blog tags',
      tags: TAGS,
      querystring: ListBlogTaxonomyQuerySchema,
      response: { 200: listOf(AdminBlogTagSchema) },
    },
    handler: async (request) => service.listTags(request.query),
  });

  app.post('/v1/admin/blog/tags', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a blog tag',
      tags: TAGS,
      body: CreateBlogTagBodySchema,
      response: { 201: dataOf(AdminBlogTagSchema) },
    },
    handler: async (request, reply) => {
      const tag = await service.createTag(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: tag });
    },
  });

  app.patch('/v1/admin/blog/tags/:blogTagId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a blog tag',
      tags: TAGS,
      params: BlogTagParamsSchema,
      body: UpdateBlogTagBodySchema,
      response: { 200: dataOf(AdminBlogTagSchema) },
    },
    handler: async (request) => ({
      data: await service.updateTag(
        requireAdminSession(request),
        request.params.blogTagId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/blog/tags/:blogTagId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a blog tag and its links to posts',
      tags: TAGS,
      params: BlogTagParamsSchema,
    },
    handler: async (request, reply) => {
      await service.removeTag(
        requireAdminSession(request),
        request.params.blogTagId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  // Authors ---------------------------------------------------------------------------------------------

  app.get('/v1/admin/blog/authors', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List blog authors',
      tags: TAGS,
      querystring: ListBlogTaxonomyQuerySchema,
      response: { 200: listOf(AdminBlogAuthorSchema) },
    },
    handler: async (request) => service.listAuthors(request.query),
  });

  app.post('/v1/admin/blog/authors', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a blog author',
      tags: TAGS,
      body: CreateBlogAuthorBodySchema,
      response: { 201: dataOf(AdminBlogAuthorSchema) },
    },
    handler: async (request, reply) => {
      const author = await service.createAuthor(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: author });
    },
  });

  app.patch('/v1/admin/blog/authors/:authorId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a blog author',
      tags: TAGS,
      params: BlogAuthorParamsSchema,
      body: UpdateBlogAuthorBodySchema,
      response: { 200: dataOf(AdminBlogAuthorSchema) },
    },
    handler: async (request) => ({
      data: await service.updateAuthor(
        requireAdminSession(request),
        request.params.authorId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/blog/authors/:authorId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a blog author who writes no post',
      tags: TAGS,
      params: BlogAuthorParamsSchema,
    },
    handler: async (request, reply) => {
      await service.removeAuthor(
        requireAdminSession(request),
        request.params.authorId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
