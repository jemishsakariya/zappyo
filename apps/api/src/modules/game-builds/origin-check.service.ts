/**
 * The two checks the proxy asks before it serves a game file (BE-0007, infrastructure/proxy/README.md):
 *
 * - **Game origin** (`{gameKey}.<GAME_DOMAIN>`, HTML documents only): allowed only for the active build of
 *   a published game that is neither disabled nor in the bin. Draft builds are never served here. The
 *   decision and its headers are cached per game for a few seconds, so a page load costs one query at most.
 * - **Preview** (`preview-{gameKey}.<GAME_DOMAIN>`, every file): allowed only with a valid preview token for
 *   this game key and build, for a `READY` build whose files still exist, of a game not in the bin, issued
 *   to an admin who is still active. A disabled game can still be previewed by an admin: the preview runs
 *   on its own origin, in the same sandbox as public play. Not cached: an admin's change shows at once.
 *
 * Both answer with the per-game headers (game-document-headers.ts). The facts arrive as `X-Zappyo-*`
 * headers; anything malformed is refused, never an error, so the proxy answers `404` or `403`.
 */
import {
  DEFAULT_RUNTIME_CONFIG,
  GameOriginCheckHeadersSchema,
  IdSchema,
  PreviewCheckHeadersSchema,
  RuntimeConfigSchema,
} from '@zappyo/validation';
import type { Logger } from 'pino';
import { z } from 'zod';

import type { Cache } from '../../common/cache/cache.js';
import {
  buildGameDocumentHeaders,
  type DocumentHeaderConfig,
  type GameDocumentHeaders,
} from './game-document-headers.js';
import type { HeaderConfigRow, OriginCheckRepository } from './origin-check.repository.js';
import type { PreviewTokens } from './preview-token.js';

export type CheckResult = { allowed: false } | { allowed: true; headers: GameDocumentHeaders };

export interface OriginCheckService {
  /** @param headers The request's headers, as Node gives them. */
  checkGameOrigin(headers: unknown): Promise<CheckResult>;
  checkPreview(headers: unknown): Promise<CheckResult>;
}

export interface OriginCheckServiceDependencies {
  repository: OriginCheckRepository;
  previewTokens: PreviewTokens;
  cache: Cache;
  logger: Logger;
  /** `GAME_DOMAIN`; a port, if any, is ignored (the proxy sends the host without it). */
  gameDomain: string;
  sites: { webOrigin: string; adminOrigin: string };
}

/** Seconds a game-origin decision is reused. Changes to the game show within this time (plus the proxy's 5). */
export const GAME_ORIGIN_CACHE_SECONDS = 10;

/** The cache name of a game's origin decision. Whatever changes what it holds invalidates it. */
export const gameOriginCacheName = (gameKey: string): string => `game-origin:${gameKey}`;

const GameDocumentHeadersSchema = z.object({
  contentSecurityPolicy: z.string(),
  permissionsPolicy: z.string(),
  isCrossOriginIsolated: z.boolean(),
});

const OriginDecisionSchema = z.object({
  /** The one build that may be served on the game's host; `null` when none may. */
  servableBuildId: IdSchema.nullable(),
  headers: GameDocumentHeadersSchema.nullable(),
});
type OriginDecision = z.infer<typeof OriginDecisionSchema>;

const HeaderConfigSchema = RuntimeConfigSchema.pick({
  isFullscreenAllowed: true,
  iframePermissions: true,
  isCrossOriginIsolated: true,
  networkAllowlist: true,
  extraHeaders: true,
});

const REFUSED: CheckResult = { allowed: false };
const NOTHING_SERVABLE: OriginDecision = { servableBuildId: null, headers: null };

export function createOriginCheckService({
  repository,
  previewTokens,
  cache,
  logger,
  gameDomain,
  sites,
}: OriginCheckServiceDependencies): OriginCheckService {
  const domainHost = gameDomain.replace(/:\d+$/, '').toLowerCase();

  /** The settings that become headers; the defaults while the game has no row. */
  function headerConfigOf(row: HeaderConfigRow | null): DocumentHeaderConfig {
    const parsed = HeaderConfigSchema.safeParse(row ?? DEFAULT_RUNTIME_CONFIG);
    if (parsed.success) {
      return parsed.data;
    }
    // Every value was checked before it was written; if one is unreadable, serve the strictest headers.
    logger.warn(
      { issues: parsed.error.issues },
      'unreadable runtime configuration; using defaults',
    );
    return HeaderConfigSchema.parse(DEFAULT_RUNTIME_CONFIG);
  }

  async function loadOriginDecision(gameKey: string): Promise<OriginDecision> {
    const game = await repository.findGameByKey(gameKey);
    if (
      game === null ||
      game.deletedAt !== null ||
      game.isDisabled ||
      game.status !== 'PUBLISHED' ||
      game.activeBuildId === null ||
      game.activeBuild?.status !== 'READY' ||
      game.activeBuild.filesDeletedAt !== null
    ) {
      return NOTHING_SERVABLE;
    }
    return {
      servableBuildId: game.activeBuildId,
      headers: buildGameDocumentHeaders(headerConfigOf(game.runtimeConfig), {
        frameAncestor: sites.webOrigin,
      }),
    };
  }

  const hostMatches = (host: string, label: string): boolean =>
    host.toLowerCase() === `${label}.${domainHost}`;

  return {
    async checkGameOrigin(rawHeaders) {
      const parsed = GameOriginCheckHeadersSchema.safeParse(rawHeaders);
      if (!parsed.success) {
        return REFUSED;
      }
      const {
        'x-zappyo-host': host,
        'x-zappyo-game-key': gameKey,
        'x-zappyo-build-id': buildId,
      } = parsed.data;
      if (!hostMatches(host, gameKey)) {
        return REFUSED;
      }
      const decision = await cache.getOrLoad(
        gameOriginCacheName(gameKey),
        { ttlSeconds: GAME_ORIGIN_CACHE_SECONDS, schema: OriginDecisionSchema },
        async () => loadOriginDecision(gameKey),
      );
      if (decision.headers === null || decision.servableBuildId !== buildId) {
        return REFUSED;
      }
      return { allowed: true, headers: decision.headers };
    },

    async checkPreview(rawHeaders) {
      const parsed = PreviewCheckHeadersSchema.safeParse(rawHeaders);
      if (!parsed.success) {
        return REFUSED;
      }
      const {
        'x-zappyo-host': host,
        'x-zappyo-game-key': gameKey,
        'x-zappyo-build-id': buildId,
        'x-zappyo-preview-token': token,
      } = parsed.data;
      const grant = previewTokens.read(token);
      if (
        grant === null ||
        grant.gameKey !== gameKey ||
        grant.buildId !== buildId ||
        !hostMatches(host, `preview-${gameKey}`)
      ) {
        return REFUSED;
      }
      const build = await repository.findPreviewBuild(gameKey, buildId);
      if (
        build === null ||
        build.status !== 'READY' ||
        build.filesDeletedAt !== null ||
        build.game.deletedAt !== null ||
        !(await repository.isActiveAdmin(grant.adminUserId))
      ) {
        return REFUSED;
      }
      return {
        allowed: true,
        headers: buildGameDocumentHeaders(headerConfigOf(build.game.runtimeConfig), {
          frameAncestor: sites.adminOrigin,
        }),
      };
    },
  };
}
