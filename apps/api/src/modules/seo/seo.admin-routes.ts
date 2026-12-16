/**
 * SEO routes for the admin panel, `/v1/admin/seo…` (kyp/backend/api-design.md, SEO). HTTP only: the rules
 * are in the service.
 *
 * - The settings need `seo.manage`. They carry the default social image as a media id, never its storage
 *   key (decision 0026).
 * - An item's SEO fields need `seo.manage` or the item's own edit permission (decision 0025 point 2), so the
 *   route only asks for a session and the service checks the rest.
 */
import {
  AdminSeoMetadataSchema,
  AdminSeoSettingsSchema,
  dataOf,
  SaveAdminSeoSettingsBodySchema,
  SaveSeoMetadataBodySchema,
  SeoMetadataParamsSchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { SeoService } from './seo.service.js';

const TAGS = ['seo'];

export function registerSeoAdminRoutes(app: ZappyoApp, { service }: { service: SeoService }): void {
  app.get('/v1/admin/seo/settings', {
    config: { permission: 'seo.manage' },
    schema: {
      summary: 'The SEO settings: title templates, defaults, canonical origin, indexing rules',
      tags: TAGS,
      response: { 200: dataOf(AdminSeoSettingsSchema) },
    },
    handler: async () => ({ data: await service.getSettings() }),
  });

  app.put('/v1/admin/seo/settings', {
    config: { permission: 'seo.manage' },
    schema: {
      summary: 'Save the SEO settings',
      tags: TAGS,
      body: SaveAdminSeoSettingsBodySchema,
      response: { 200: dataOf(AdminSeoSettingsSchema) },
    },
    handler: async (request) => ({
      data: await service.saveSettings(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/seo/metadata/:entityType/:entityId', {
    config: { permission: 'authenticated' },
    schema: {
      summary:
        "One page's SEO fields, with the values the public would get (seo.manage or the item's edit permission)",
      tags: TAGS,
      params: SeoMetadataParamsSchema,
      response: { 200: dataOf(AdminSeoMetadataSchema) },
    },
    handler: async (request) => ({
      data: await service.getMetadata(
        requireAdminSession(request),
        request.params.entityType,
        request.params.entityId,
      ),
    }),
  });

  app.put('/v1/admin/seo/metadata/:entityType/:entityId', {
    config: { permission: 'authenticated' },
    schema: {
      summary: "Save one page's SEO fields, its index switch and a game's social image",
      tags: TAGS,
      params: SeoMetadataParamsSchema,
      body: SaveSeoMetadataBodySchema,
      response: { 200: dataOf(AdminSeoMetadataSchema) },
    },
    handler: async (request) => ({
      data: await service.saveMetadata(
        requireAdminSession(request),
        request.params.entityType,
        request.params.entityId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });
}
