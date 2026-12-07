/**
 * Category routes, `/v1/admin/categories…` (kyp/backend/api-design.md, categories). HTTP only: the rules
 * are in the service. Every route needs `categories.manage`.
 */
import {
  AdminCategorySchema,
  AdminCategoryTreeSchema,
  CategoryParamsSchema,
  CreateCategoryBodySchema,
  dataOf,
  DeleteCategoryQuerySchema,
  MergeCategoryBodySchema,
  ReorderCategoriesBodySchema,
  UpdateCategoryBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { CategoriesService } from './categories.service.js';

const TAGS = ['categories'];
const PERMISSION = 'categories.manage';

export function registerCategoriesRoutes(
  app: ZappyoApp,
  { service }: { service: CategoriesService },
): void {
  // Read by the category screens and by the games list and editor: the service checks the permission.
  app.get('/v1/admin/categories', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'Every category, in tree order',
      tags: TAGS,
      response: { 200: AdminCategoryTreeSchema },
    },
    handler: async (request) => ({ data: await service.tree(requireAdminSession(request)) }),
  });

  app.post('/v1/admin/categories', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Create a category',
      tags: TAGS,
      body: CreateCategoryBodySchema,
      response: { 201: dataOf(AdminCategorySchema) },
    },
    handler: async (request, reply) => {
      const category = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: category });
    },
  });

  app.put('/v1/admin/categories/order', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Put the subcategories of one parent in a new order',
      tags: TAGS,
      body: ReorderCategoriesBodySchema,
      response: { 200: AdminCategoryTreeSchema },
    },
    handler: async (request) => ({
      data: await service.reorder(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/categories/:categoryId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One category',
      tags: TAGS,
      params: CategoryParamsSchema,
      response: { 200: dataOf(AdminCategorySchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.categoryId) }),
  });

  app.patch('/v1/admin/categories/:categoryId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change or move a category',
      tags: TAGS,
      params: CategoryParamsSchema,
      body: UpdateCategoryBodySchema,
      response: { 200: dataOf(AdminCategorySchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.categoryId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/categories/:categoryId/merge', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Move every game to another category, then delete this one',
      tags: TAGS,
      params: CategoryParamsSchema,
      body: MergeCategoryBodySchema,
      response: { 200: dataOf(AdminCategorySchema) },
    },
    handler: async (request) => ({
      data: await service.merge(
        requireAdminSession(request),
        request.params.categoryId,
        request.body.targetCategoryId,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/categories/:categoryId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a category; one with games needs `targetCategoryId` to receive them',
      tags: TAGS,
      params: CategoryParamsSchema,
      querystring: DeleteCategoryQuerySchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.categoryId,
        request.query.targetCategoryId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
