/**
 * Advertising routes for the admin panel, `/v1/admin/ads…` (kyp/backend/api-design.md, advertisements).
 * HTTP only: the rules are in the services. Reads need `ads.view` and writes `ads.manage`, except the
 * status chips every signed-in admin sees, and a game's ads switch, which the service checks
 * (`ads.view` / `games.view` to read, `ads.manage` / `games.edit` to save).
 */
import {
  AdminAdProviderSchema,
  AdminAdsSettingsSchema,
  AdminAdsTxtSchema,
  AdminConsentSettingsSchema,
  AdminGameAdsSchema,
  AdProviderCheckSchema,
  AdProviderParamsSchema,
  AdReportQuerySchema,
  AdReportSchema,
  AdsOverviewSchema,
  AdsStatusSchema,
  AdsSwitchBodySchema,
  dataOf,
  GameParamsSchema,
  SaveAdsSettingsBodySchema,
  SaveAdsTxtBodySchema,
  SaveConsentSettingsBodySchema,
  SaveGameAdsBodySchema,
  UpdateAdProviderBodySchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { AdsSettingsService } from './ads-settings.service.js';
import type { GameAdsService } from './game-ads.service.js';
import type { AdProvidersService } from './providers.service.js';
import type { AdReportsService } from './reports.service.js';

const TAGS = ['advertisements'];

export interface AdsAdminRoutesServices {
  settings: AdsSettingsService;
  providers: AdProvidersService;
  reports: AdReportsService;
  gameAds: GameAdsService;
}

export function registerAdsAdminRoutes(
  app: ZappyoApp,
  { settings, providers, reports, gameAds }: AdsAdminRoutesServices,
): void {
  app.get('/v1/admin/ads/overview', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'The advertising overview: switches, providers, placement and campaign counts',
      tags: TAGS,
      response: { 200: dataOf(AdsOverviewSchema) },
    },
    handler: async () => ({ data: await settings.overview() }),
  });

  app.get('/v1/admin/ads/status', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'Whether ads are on and test mode is on, for the top bar of every admin',
      tags: TAGS,
      response: { 200: dataOf(AdsStatusSchema) },
    },
    handler: async () => ({ data: await settings.status() }),
  });

  app.put('/v1/admin/ads/switch', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'The emergency switch: every ad on or off, with the reason (audited)',
      tags: TAGS,
      body: AdsSwitchBodySchema,
      response: { 200: dataOf(AdsStatusSchema) },
    },
    handler: async (request) => ({
      data: await settings.setSwitch(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/ads/settings', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'Test mode, interstitial frequency limits and the pre-game and mid-game switches',
      tags: TAGS,
      response: { 200: dataOf(AdminAdsSettingsSchema) },
    },
    handler: async () => ({ data: await settings.getSettings() }),
  });

  app.put('/v1/admin/ads/settings', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Save the ad settings',
      tags: TAGS,
      body: SaveAdsSettingsBodySchema,
      response: { 200: dataOf(AdminAdsSettingsSchema) },
    },
    handler: async (request) => ({
      data: await settings.saveSettings(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/ads/consent', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'The consent settings',
      tags: TAGS,
      response: { 200: dataOf(AdminConsentSettingsSchema) },
    },
    handler: async () => ({ data: await settings.getConsent() }),
  });

  app.put('/v1/admin/ads/consent', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Save the consent settings',
      tags: TAGS,
      body: SaveConsentSettingsBodySchema,
      response: { 200: dataOf(AdminConsentSettingsSchema) },
    },
    handler: async (request) => ({
      data: await settings.saveConsent(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/ads/ads-txt', {
    config: { permission: 'ads.view' },
    schema: {
      summary: "The ads.txt text, with the lines Google asks for from the providers' publisher ids",
      tags: TAGS,
      response: { 200: dataOf(AdminAdsTxtSchema) },
    },
    handler: async () => ({ data: await settings.getAdsTxt() }),
  });

  app.put('/v1/admin/ads/ads-txt', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Save ads.txt, checked line by line',
      tags: TAGS,
      body: SaveAdsTxtBodySchema,
      response: { 200: dataOf(AdminAdsTxtSchema) },
    },
    handler: async (request) => ({
      data: await settings.saveAdsTxt(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/ads/providers', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'The three ad providers (a fixed list: not paginated). Secrets show only isSet',
      tags: TAGS,
      response: { 200: dataOf(z.array(AdminAdProviderSchema)) },
    },
    handler: async () => ({ data: await providers.list() }),
  });

  app.patch('/v1/admin/ads/providers/:providerId', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: 'Switch a provider on or off, set its public ids and its secrets (write-only)',
      tags: TAGS,
      params: AdProviderParamsSchema,
      body: UpdateAdProviderBodySchema,
      response: { 200: dataOf(AdminAdProviderSchema) },
    },
    handler: async (request) => ({
      data: await providers.update(
        requireAdminSession(request),
        request.params.providerId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/ads/providers/:providerId/test-connection', {
    config: { permission: 'ads.manage' },
    schema: {
      summary: "Check what can be checked without the provider's API, and store the result",
      tags: TAGS,
      params: AdProviderParamsSchema,
      response: { 200: dataOf(AdProviderCheckSchema) },
    },
    handler: async (request) => ({
      data: await providers.testConnection(
        requireAdminSession(request),
        request.params.providerId,
        requestContextOf(request),
      ),
    }),
  });

  app.get('/v1/admin/ads/reports', {
    config: { permission: 'ads.view' },
    schema: {
      summary: 'Provider-reported ad numbers by date, placement, game, device or country',
      tags: TAGS,
      querystring: AdReportQuerySchema,
      response: { 200: dataOf(AdReportSchema) },
    },
    handler: async (request) => ({ data: await reports.report(request.query) }),
  });

  app.get('/v1/admin/games/:gameId/ads', {
    config: { permission: 'authenticated' },
    schema: {
      summary:
        "A game's ads switch, ad capabilities and age classification (ads.view or games.view)",
      tags: TAGS,
      params: GameParamsSchema,
      response: { 200: dataOf(AdminGameAdsSchema) },
    },
    handler: async (request) => ({
      data: await gameAds.get(requireAdminSession(request), request.params.gameId),
    }),
  });

  app.put('/v1/admin/games/:gameId/ads', {
    config: { permission: 'authenticated' },
    schema: {
      summary: "Save a game's ads switch, a game edit (ads.manage or games.edit)",
      tags: TAGS,
      params: GameParamsSchema,
      body: SaveGameAdsBodySchema,
      response: { 200: dataOf(AdminGameAdsSchema) },
    },
    handler: async (request) => ({
      data: await gameAds.save(
        requireAdminSession(request),
        request.params.gameId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });
}
