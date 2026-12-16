/**
 * Placement, ad unit and campaign routes for the admin panel (kyp/backend/api-design.md, advertisements).
 * Reads need `ads.view`, writes `ads.manage`. HTTP only: the rules are in the services.
 */
import {
  AdCampaignParamsSchema,
  AdminAdCampaignSchema,
  AdminAdPlacementSchema,
  AdminAdUnitSchema,
  AdPlacementParamsSchema,
  AdUnitParamsSchema,
  CreateAdCampaignBodySchema,
  CreateAdPlacementBodySchema,
  CreateAdUnitBodySchema,
  dataOf,
  ListAdCampaignsQuerySchema,
  listOf,
  UpdateAdCampaignBodySchema,
  UpdateAdPlacementBodySchema,
  UpdateAdUnitBodySchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { AdCampaignsService } from './campaigns.service.js';
import type { AdPlacementsService } from './placements.service.js';
import type { AdUnitsService } from './units.service.js';

const TAGS = ['advertisements'];

export interface AdsInventoryRoutesServices {
  placements: AdPlacementsService;
  units: AdUnitsService;
  campaigns: AdCampaignsService;
}

export function registerAdsInventoryRoutes(
  app: ZappyoApp,
  { placements, units, campaigns }: AdsInventoryRoutesServices,
): void {
  // ── Placements ──────────────────────────────────────────────────────────────────────────────────────

  app.get('/v1/admin/ads/placements', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'Every ad placement in the website’s order (a short list: not paginated)',
      tags: TAGS,
      response: { 200: dataOf(z.array(AdminAdPlacementSchema)) },
    },
    handler: async () => ({ data: await placements.list() }),
  });

  app.post('/v1/admin/ads/placements', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Add a homepage placement, drawn by an AD_SLOT section with its key',
      tags: TAGS,
      body: CreateAdPlacementBodySchema,
      response: { 201: dataOf(AdminAdPlacementSchema) },
    },
    handler: async (request, reply) => {
      const placement = await placements.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: placement });
    },
  });

  app.patch('/v1/admin/ads/placements/:placementId', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Change a placement: switch, page types, devices, sizes, what fills it',
      tags: TAGS,
      params: AdPlacementParamsSchema,
      body: UpdateAdPlacementBodySchema,
      response: { 200: dataOf(AdminAdPlacementSchema) },
    },
    handler: async (request) => ({
      data: await placements.update(
        requireAdminSession(request),
        request.params.placementId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/ads/placements/:placementId', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Delete a placement an admin added (the six system placements stay)',
      tags: TAGS,
      params: AdPlacementParamsSchema,
    },
    handler: async (request, reply) => {
      await placements.remove(
        requireAdminSession(request),
        request.params.placementId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  // ── Ad units ────────────────────────────────────────────────────────────────────────────────────────

  app.get('/v1/admin/ads/units', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'Every ad unit (a short list: not paginated)',
      tags: TAGS,
      response: { 200: dataOf(z.array(AdminAdUnitSchema)) },
    },
    handler: async () => ({ data: await units.list() }),
  });

  app.post('/v1/admin/ads/units', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Add an ad unit: a display unit for a placement, or an in-game format',
      tags: TAGS,
      body: CreateAdUnitBodySchema,
      response: { 201: dataOf(AdminAdUnitSchema) },
    },
    handler: async (request, reply) => {
      const unit = await units.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: unit });
    },
  });

  app.patch('/v1/admin/ads/units/:unitId', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Change an ad unit: name, unit id, placement, switch',
      tags: TAGS,
      params: AdUnitParamsSchema,
      body: UpdateAdUnitBodySchema,
      response: { 200: dataOf(AdminAdUnitSchema) },
    },
    handler: async (request) => ({
      data: await units.update(
        requireAdminSession(request),
        request.params.unitId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/ads/units/:unitId', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Delete an ad unit',
      tags: TAGS,
      params: AdUnitParamsSchema,
    },
    handler: async (request, reply) => {
      await units.remove(
        requireAdminSession(request),
        request.params.unitId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  // ── Campaigns ───────────────────────────────────────────────────────────────────────────────────────

  app.get('/v1/admin/ads/campaigns', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'A page of campaigns, newest start first; filter by status',
      tags: TAGS,
      querystring: ListAdCampaignsQuerySchema,
      response: { 200: listOf(AdminAdCampaignSchema) },
    },
    handler: async (request) => campaigns.list(request.query),
  });

  app.get('/v1/admin/ads/campaigns/:campaignId', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'One campaign',
      tags: TAGS,
      params: AdCampaignParamsSchema,
      response: { 200: dataOf(AdminAdCampaignSchema) },
    },
    handler: async (request) => ({ data: await campaigns.get(request.params.campaignId) }),
  });

  app.post('/v1/admin/ads/campaigns', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Create a campaign: image, link, dates, priority, placements',
      tags: TAGS,
      body: CreateAdCampaignBodySchema,
      response: { 201: dataOf(AdminAdCampaignSchema) },
    },
    handler: async (request, reply) => {
      const campaign = await campaigns.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: campaign });
    },
  });

  app.put('/v1/admin/ads/campaigns/:campaignId', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Replace a campaign (every field is sent)',
      tags: TAGS,
      params: AdCampaignParamsSchema,
      body: UpdateAdCampaignBodySchema,
      response: { 200: dataOf(AdminAdCampaignSchema) },
    },
    handler: async (request) => ({
      data: await campaigns.replace(
        requireAdminSession(request),
        request.params.campaignId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/ads/campaigns/:campaignId', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Delete a campaign',
      tags: TAGS,
      params: AdCampaignParamsSchema,
    },
    handler: async (request, reply) => {
      await campaigns.remove(
        requireAdminSession(request),
        request.params.campaignId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
