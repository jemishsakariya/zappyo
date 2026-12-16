import {
  AdminDeveloperListItemSchema,
  AdminDeveloperSchema,
  type AdminDeveloper,
  type AdminDeveloperListItem,
  type ListDevelopersQuery,
  type UpdateDeveloperBody,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the admin developer routes (kyp/backend/api-design.md, developers; P6-BE-15). No React
 * here: the hooks that cache them are in developers.queries.ts. Reading needs `submissions.view`, editing
 * `submissions.review`. Developers are made by their first submission; there is no create or delete route.
 */

function developerPath(developerId: string): string {
  return `/developers/${encodeURIComponent(developerId)}`;
}

/** `GET /developers`: a page of developers with their submission and game counts. */
export function listDevelopers(
  params: ListDevelopersQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminDeveloperListItem>> {
  return apiClient.list('/developers', AdminDeveloperListItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /developers/:id`: the developer with their submissions and games, newest first. */
export function getDeveloper(developerId: string, signal?: AbortSignal): Promise<AdminDeveloper> {
  return apiClient.get(developerPath(developerId), AdminDeveloperSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PATCH /developers/:id`: details or internal notes, with the loaded `updatedAt`. */
export function updateDeveloper(
  developerId: string,
  body: UpdateDeveloperBody,
): Promise<AdminDeveloper> {
  return apiClient.send('PATCH', developerPath(developerId), AdminDeveloperSchema, { body });
}
