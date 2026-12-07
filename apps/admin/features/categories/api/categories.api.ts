import {
  AdminCategorySchema,
  type AdminCategory,
  type CreateCategoryBodySchema,
  type ReorderCategoriesBody,
  type UpdateCategoryBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient } from '@/services/api-client';

/*
 * Plain calls to the category routes (kyp/backend/api-design.md, categories). No React here: the hooks that
 * cache them are in categories.queries.ts. Every route needs `categories.manage`.
 */

/** The whole tree, flat in tree order: a parent first, then its children by `sortOrder`. */
const CategoryTreeSchema = z.array(AdminCategorySchema);

function categoryPath(categoryId: string): string {
  return `/categories/${encodeURIComponent(categoryId)}`;
}

/** `GET /categories`: every category, in tree order. */
export function listCategories(signal?: AbortSignal): Promise<AdminCategory[]> {
  return apiClient.get('/categories', CategoryTreeSchema, signal === undefined ? {} : { signal });
}

/** `GET /categories/:categoryId`: one category, with its icon and banner. */
export function getCategory(categoryId: string, signal?: AbortSignal): Promise<AdminCategory> {
  return apiClient.get(
    categoryPath(categoryId),
    AdminCategorySchema,
    signal === undefined ? {} : { signal },
  );
}

/** What a create sends: the fields left out take the schema's defaults on the server. */
export type NewCategoryBody = z.input<typeof CreateCategoryBodySchema>;

/** `POST /categories`: a new category, last among its parent's children. */
export function createCategory(body: NewCategoryBody): Promise<AdminCategory> {
  return apiClient.send('POST', '/categories', AdminCategorySchema, { body });
}

/** `PATCH /categories/:categoryId`: changes some fields, with the `updatedAt` that was loaded. */
export function updateCategory(
  categoryId: string,
  body: UpdateCategoryBody,
): Promise<AdminCategory> {
  return apiClient.send('PATCH', categoryPath(categoryId), AdminCategorySchema, { body });
}

/** `PUT /categories/order`: the children of one parent in their new order. Returns the whole tree. */
export function reorderCategories(body: ReorderCategoriesBody): Promise<AdminCategory[]> {
  return apiClient.send('PUT', '/categories/order', CategoryTreeSchema, { body });
}
