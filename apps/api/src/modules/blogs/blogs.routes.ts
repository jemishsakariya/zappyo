/**
 * The public blog routes, `/v1/blog/…` (kyp/backend/api-design.md, blogs; P4-BE-08): published posts, one
 * post, the categories and one category.
 */
import {
  dataOf,
  listOf,
  ListPublicBlogPostsQuerySchema,
  PublicBlogCategoryParamsSchema,
  PublicBlogCategorySchema,
  PublicBlogPostListItemSchema,
  PublicBlogPostParamsSchema,
  PublicBlogPostSchema,
} from '@zappyo/validation';
import { z } from 'zod';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicBlogService } from './blogs.public-service.js';

/** Public lists and single items (kyp/backend/caching.md section 8). */
const PUBLIC_CACHE_CONTROL = 'public, max-age=60';
const TAGS = ['blogs'];

export function registerPublicBlogRoutes(
  app: ZappyoApp,
  { service }: { service: PublicBlogService },
): void {
  app.get('/v1/blog/posts', {
    schema: {
      summary: 'Published blog posts, newest first',
      tags: TAGS,
      querystring: ListPublicBlogPostsQuerySchema,
      response: { 200: listOf(PublicBlogPostListItemSchema) },
    },
    handler: async (request, reply) => {
      const page = await service.listPosts(request.query);
      return reply.header('cache-control', PUBLIC_CACHE_CONTROL).send(page);
    },
  });

  app.get('/v1/blog/posts/:slug', {
    schema: {
      summary: 'One published blog post',
      tags: TAGS,
      params: PublicBlogPostParamsSchema,
      response: { 200: dataOf(PublicBlogPostSchema) },
    },
    handler: async (request, reply) => {
      const post = await service.getPost(request.params.slug);
      return reply.header('cache-control', PUBLIC_CACHE_CONTROL).send({ data: post });
    },
  });

  app.get('/v1/blog/categories', {
    schema: {
      summary: 'Blog categories with at least one published post',
      tags: TAGS,
      response: { 200: dataOf(z.array(PublicBlogCategorySchema)) },
    },
    handler: async (_request, reply) => {
      const categories = await service.listCategories();
      return reply.header('cache-control', PUBLIC_CACHE_CONTROL).send({ data: categories });
    },
  });

  app.get('/v1/blog/categories/:slug', {
    schema: {
      summary: 'One blog category',
      tags: TAGS,
      params: PublicBlogCategoryParamsSchema,
      response: { 200: dataOf(PublicBlogCategorySchema) },
    },
    handler: async (request, reply) => {
      const category = await service.getCategory(request.params.slug);
      return reply.header('cache-control', PUBLIC_CACHE_CONTROL).send({ data: category });
    },
  });
}
