/**
 * `GET /v1/admin/analytics/…` (P7-BE-07, kyp/backend/api-design.md, analytics): seven reports, each behind
 * `analytics.view`, reading only the daily summary tables. HTTP only; the rules are in the service.
 */
import {
  AnalyticsCategoriesReportSchema,
  AnalyticsDevicesReportSchema,
  AnalyticsGameParamsSchema,
  AnalyticsGameQuerySchema,
  AnalyticsGameReportSchema,
  AnalyticsGameRowSchema,
  AnalyticsGamesQuerySchema,
  AnalyticsOverviewSchema,
  AnalyticsReportQuerySchema,
  AnalyticsSearchQueriesQuerySchema,
  AnalyticsSearchQueriesReportSchema,
  AnalyticsTrafficSourcesReportSchema,
  dataOf,
  listOf,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { AnalyticsReportsService } from './reports.service.js';

const PERMISSION = 'analytics.view';
const TAGS = ['analytics'];

export function registerAnalyticsReportRoutes(
  app: ZappyoApp,
  { service }: { service: AnalyticsReportsService },
): void {
  app.get('/v1/admin/analytics/overview', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Site-wide numbers for a date range, with one row per day',
      tags: TAGS,
      querystring: AnalyticsReportQuerySchema,
      response: { 200: dataOf(AnalyticsOverviewSchema) },
    },
    handler: async (request) => ({ data: await service.overview(request.query) }),
  });

  app.get('/v1/admin/analytics/games', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Numbers per game for a date range, paged and sorted',
      tags: TAGS,
      querystring: AnalyticsGamesQuerySchema,
      response: { 200: listOf(AnalyticsGameRowSchema) },
    },
    handler: async (request) => service.games(request.query),
  });

  app.get('/v1/admin/analytics/games/:gameId', {
    config: { permission: PERMISSION },
    schema: {
      summary: "One game's numbers for a date range, with one row per day",
      tags: TAGS,
      params: AnalyticsGameParamsSchema,
      querystring: AnalyticsGameQuerySchema,
      response: { 200: dataOf(AnalyticsGameReportSchema) },
    },
    handler: async (request) => ({
      data: await service.game(request.params.gameId, request.query),
    }),
  });

  app.get('/v1/admin/analytics/categories', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Numbers per category for a date range',
      tags: TAGS,
      querystring: AnalyticsReportQuerySchema,
      response: { 200: dataOf(AnalyticsCategoriesReportSchema) },
    },
    handler: async (request) => ({ data: await service.categories(request.query) }),
  });

  app.get('/v1/admin/analytics/search-queries', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'The most searched terms and the terms that found nothing',
      tags: TAGS,
      querystring: AnalyticsSearchQueriesQuerySchema,
      response: { 200: dataOf(AnalyticsSearchQueriesReportSchema) },
    },
    handler: async (request) => ({ data: await service.searchQueries(request.query) }),
  });

  app.get('/v1/admin/analytics/devices', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Numbers per device class for a date range',
      tags: TAGS,
      querystring: AnalyticsReportQuerySchema,
      response: { 200: dataOf(AnalyticsDevicesReportSchema) },
    },
    handler: async (request) => ({ data: await service.devices(request.query) }),
  });

  app.get('/v1/admin/analytics/traffic-sources', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Numbers per traffic source for a date range',
      tags: TAGS,
      querystring: AnalyticsReportQuerySchema,
      response: { 200: dataOf(AnalyticsTrafficSourcesReportSchema) },
    },
    handler: async (request) => ({ data: await service.trafficSources(request.query) }),
  });
}
