import {
  AdminHomepageSectionSchema,
  HomepageSectionTypeInfoSchema,
  type AdminHomepageSection,
  type CreateHomepageSectionBody,
  type HomepageSectionTypeInfo,
  type ReplaceHomepageSectionGamesBody,
  type UpdateHomepageSectionBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient } from '@/services/api-client';

/*
 * Plain calls to the homepage routes (kyp/backend/api-design.md, homepage; decision BE-0017). No React
 * here: the hooks that cache them are in homepage.queries.ts. Every route needs `homepage.manage`.
 */

const SectionListSchema = z.array(AdminHomepageSectionSchema);

function sectionPath(sectionId: string): string {
  return `/homepage/sections/${encodeURIComponent(sectionId)}`;
}

/** `GET /homepage/section-types`: the types the editor offers, with each one's starting settings. */
export function listSectionTypes(signal?: AbortSignal): Promise<HomepageSectionTypeInfo[]> {
  return apiClient.get('/homepage/section-types', z.array(HomepageSectionTypeInfoSchema), {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /homepage/sections`: every section in homepage order, with its hand-picked games. */
export function listSections(signal?: AbortSignal): Promise<AdminHomepageSection[]> {
  return apiClient.get('/homepage/sections', SectionListSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `POST /homepage/sections`: a new section, at the end of the homepage. */
export function createSection(body: CreateHomepageSectionBody): Promise<AdminHomepageSection> {
  return apiClient.send('POST', '/homepage/sections', AdminHomepageSectionSchema, { body });
}

/** `PATCH /homepage/sections/:id`: changes some fields, with the `updatedAt` that was loaded. */
export function updateSection(
  sectionId: string,
  body: UpdateHomepageSectionBody,
): Promise<AdminHomepageSection> {
  return apiClient.send('PATCH', sectionPath(sectionId), AdminHomepageSectionSchema, { body });
}

/** `PUT /homepage/sections/order`: every section once, in the new order; returns the whole list. */
export function reorderSections(sectionIds: readonly string[]): Promise<AdminHomepageSection[]> {
  return apiClient.send('PUT', '/homepage/sections/order', SectionListSchema, {
    body: { sectionIds: [...sectionIds] },
  });
}

/** `PUT /homepage/sections/:id/games`: the whole hand-picked list, in order. */
export function replaceSectionGames(
  sectionId: string,
  body: ReplaceHomepageSectionGamesBody,
): Promise<AdminHomepageSection> {
  return apiClient.send('PUT', `${sectionPath(sectionId)}/games`, AdminHomepageSectionSchema, {
    body,
  });
}

/** `DELETE /homepage/sections/:id`. */
export function deleteSection(sectionId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', sectionPath(sectionId));
}
