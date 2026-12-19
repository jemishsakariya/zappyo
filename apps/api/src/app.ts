/**
 * Builds the Fastify app: plugins, modules and the error handler. Used by main.ts and by tests, which
 * call it with their own config and logger. Building the app never opens a network port; `listen()`
 * (main.ts) or `inject()` (tests) finishes loading it.
 */
import fastifyCookie from '@fastify/cookie';
import type { DatabaseClient } from '@zappyo/database';
import { DISABLED_MONITOR, type ErrorMonitor } from '@zappyo/monitoring';
import { createStorage, type Storage } from '@zappyo/storage';
import {
  ContactSettingsSchema,
  defaultRuntimeConfigOf,
  EmailSettingsSchema,
  GamesSettingsSchema,
  PlayerSettingsSchema,
  type PlayerSettings,
  queuePrefixOf,
  RegistrationSettingsSchema,
  type RuntimeConfig,
  SubmissionsSettingsSchema,
  UploadsSettingsSchema,
  type UploadsSettings,
} from '@zappyo/validation';
import Fastify, { LogController, type FastifyBaseLogger } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Logger } from 'pino';

import { registerCsrfProtection } from './common/auth/csrf.js';
import { registerAdminGuard } from './common/auth/permission-guard.js';
import { registerPlayerGuard } from './common/auth/player-session.js';
import {
  adminSessionCookie,
  playerSessionCookie,
  ratingVoterCookie,
} from './common/auth/session-cookie.js';
import { createCache } from './common/cache/cache.js';
import { CACHED_READS, cachedReadGroupsFor } from './common/cache/cached-reads.js';
import { createCacheInvalidator } from './common/cache/cache-invalidator.js';
import { createRedisKeys, type RedisClient, type RedisKeys } from './common/cache/redis.js';
import { createAuditLog } from './common/audit/index.js';
import { createBotChecker, registerBotCheck } from './common/bot-check/index.js';
import { createIpHasher, createVoterHasher, secretBoxFromConfig } from './common/crypto/index.js';
import {
  createEmailNotifier,
  createQueueEmailOutbox,
  type EmailOutbox,
} from './common/email/index.js';
import { registerErrorHandling } from './common/errors/index.js';
import { createHtmlSanitizer } from './common/html/sanitize.js';
import type { ZappyoApp } from './common/http/app-types.js';
import { createRequestIdGenerator } from './common/http/request-id.js';
import {
  DEFAULT_BODY_LIMIT_BYTES,
  registerBodyLimits,
  SERVER_TIMEOUTS,
} from './common/http/request-limits.js';
import { registerRouteList } from './common/http/route-list.js';
import { registerResponseHeaders } from './common/http/security-headers.js';
import { createProxyTrust } from './common/http/trusted-proxies.js';
import { registerOpenApi } from './common/openapi/openapi.js';
import { createJobProducer, type JobProducer } from './common/queues/job-producer.js';
import { createQueueInspector, type QueueInspector } from './common/queues/queue-inspector.js';
import { DEFAULT_RATE_LIMITS, type RateLimitRules } from './common/rate-limit/buckets.js';
import { registerRateLimits } from './common/rate-limit/rate-limit-hook.js';
import { registerIdempotency } from './common/http/idempotency.js';
import { createRateLimiter } from './common/rate-limit/rate-limiter.js';
import { systemClock, type Clock } from './common/time/clock.js';
import type { Config } from './config/config.js';
import {
  createAdminAuthModule,
  DEFAULT_LOCKOUT_POLICY,
  type LockoutPolicy,
} from './modules/admin-auth/index.js';
import { adminUsersModule } from './modules/admin-users/index.js';
import { advertisementsModule } from './modules/advertisements/index.js';
import { analyticsModule, dashboardModule } from './modules/analytics/index.js';
import { auditLogsModule } from './modules/audit-logs/index.js';
import { blogsModule } from './modules/blogs/index.js';
import { categoriesModule } from './modules/categories/index.js';
import { faqsModule } from './modules/faqs/index.js';
import { collectionsModule } from './modules/collections/index.js';
import { contactModule } from './modules/contact/index.js';
import { developersModule } from './modules/developers/index.js';
import type { ExternalCheckOptions } from './modules/games/external-source.check.js';
import { gamesModule } from './modules/games/index.js';
import { gameBuildsModule } from './modules/game-builds/index.js';
import { gameReportsModule } from './modules/game-reports/index.js';
import { healthModule } from './modules/health/index.js';
import { homepageModule } from './modules/homepage/index.js';
import { inboxModule } from './modules/inbox/index.js';
import { navigationModule } from './modules/navigation/index.js';
import { mediaModule } from './modules/media/index.js';
import { pagesModule } from './modules/pages/index.js';
import { createPlayerAuthModule } from './modules/player-auth/index.js';
import { playerLibraryModule } from './modules/player-library/index.js';
import { searchModule } from './modules/search/index.js';
import { securityModule } from './modules/security/index.js';
import { createSeo, seoModule } from './modules/seo/index.js';
import { settingsModule } from './modules/settings/index.js';
import { submissionsModule } from './modules/submissions/index.js';
import { systemModule } from './modules/system/index.js';
import { tagsModule } from './modules/tags/index.js';
import { uploadsModule } from './modules/uploads/index.js';

/** Everything the app uses from outside. main.ts creates them; the caller also closes them. */
export interface AppDependencies {
  config: Config;
  logger: Logger;
  database: DatabaseClient;
  redis: RedisClient;
  /** Redis key builder. Defaults to `zappyo:{env}:…`; tests pass one with their own scope. */
  redisKeys?: RedisKeys;
  /** Rate-limit numbers. Defaults to kyp/backend/security.md section 2; tests pass smaller ones. */
  rateLimits?: RateLimitRules;
  /** The current time. Tests pass a manual clock to move time forward. */
  clock?: Clock;
  /** Admin account lockout numbers. Defaults to kyp/backend/auth-and-permissions.md section 8. */
  lockoutPolicy?: LockoutPolicy;
  /**
   * Adds jobs for the worker. Defaults to BullMQ on `REDIS_URL` with the environment's queue prefix; the
   * app closes the one it creates.
   */
  jobs?: JobProducer;
  /**
   * Reads the job queues for the system views (P7-BE-08). Defaults to BullMQ on `REDIS_URL` with the
   * environment's queue prefix; the app closes the one it creates. Tests pass one with their own prefix.
   */
  queues?: QueueInspector;
  /** Queues emails for the worker. Defaults to `send-email` jobs; tests capture the emails instead. */
  emailOutbox?: EmailOutbox;
  /** File storage. Defaults to `@zappyo/storage` with `config.storage`; the app closes the one it creates. */
  storage?: Storage;
  /**
   * Tests only: how the external game URL check connects (a local resolver, certificate and address rule).
   * Production always uses the real DNS and refuses every address that is not public.
   */
  externalFetch?: ExternalCheckOptions['fetch'];
  /**
   * The error tracker (P8-BE-12): server errors and CSP violation counts are reported to it. main.ts makes
   * it from `config.monitoring`; the disabled monitor, which sends nothing, when left out.
   */
  monitor?: ErrorMonitor;
}

export async function buildApp({
  config,
  logger,
  database,
  redis,
  redisKeys = createRedisKeys(config.environment),
  rateLimits = DEFAULT_RATE_LIMITS,
  clock = systemClock,
  lockoutPolicy = DEFAULT_LOCKOUT_POLICY,
  jobs,
  queues,
  emailOutbox,
  storage,
  externalFetch,
  monitor = DISABLED_MONITOR,
}: AppDependencies): Promise<ZappyoApp> {
  const isTrustedProxy = createProxyTrust(config.server.trustedProxies);
  // Typed as Fastify's logger interface, so plugins and routes see one logger type.
  const loggerInstance: FastifyBaseLogger = logger;

  const app = Fastify({
    loggerInstance,
    genReqId: createRequestIdGenerator(isTrustedProxy),
    requestIdHeader: false,
    logController: new LogController({ requestIdLogLabel: 'requestId' }),
    // The client's address (`request.ip`) comes from X-Forwarded-For only when our own proxy sent it.
    trustProxy: (address) => isTrustedProxy(address),
    // Set on purpose, not left to Fastify's defaults (P8-BE-07, kyp/backend/security.md section 15).
    bodyLimit: DEFAULT_BODY_LIMIT_BYTES,
    ...SERVER_TIMEOUTS,
  }).withTypeProvider<ZodTypeProvider>();

  // First, so they see every route registered after them.
  registerRouteList(app);
  registerBodyLimits(app);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app, monitor);
  registerResponseHeaders(app);
  await app.register(fastifyCookie);
  const adminCookie = adminSessionCookie(config.cookies.adminSecure);
  const rateLimiter = createRateLimiter({
    redis,
    keys: redisKeys,
    rules: rateLimits,
    logger,
    hashKeyHex: config.hashing.keyHex,
  });
  registerRateLimits(app, rateLimiter, {
    adminCookieName: adminCookie.name,
    websiteSecret: config.website.secret,
  });
  await registerOpenApi(app, { serveUi: config.docs.enabled });

  // Connects to Redis only when the first job is added, so building the app stays cheap.
  let jobProducer = jobs;
  if (jobProducer === undefined) {
    const ownProducer = createJobProducer({
      redisUrl: config.redis.url,
      prefix: queuePrefixOf(config.environment),
      logger,
    });
    app.addHook('onClose', () => ownProducer.close());
    jobProducer = ownProducer;
  }
  const outbox = emailOutbox ?? createQueueEmailOutbox(jobProducer);
  // Like the producer, it connects only when an admin first opens a system view.
  let queueInspector = queues;
  if (queueInspector === undefined) {
    const ownInspector = createQueueInspector({
      redisUrl: config.redis.url,
      prefix: queuePrefixOf(config.environment),
      logger,
    });
    app.addHook('onClose', () => ownInspector.close());
    queueInspector = ownInspector;
  }

  // The S3 client connects on its first request.
  let fileStorage = storage;
  if (fileStorage === undefined) {
    const ownStorage = createStorage(config.storage);
    app.addHook('onClose', () => {
      ownStorage.close();
    });
    fileStorage = ownStorage;
  }

  const hashIp = createIpHasher(config.hashing.keyHex);
  const secretBox = secretBoxFromConfig(config.encryption);
  const cache = createCache({ redis, keys: redisKeys, logger });
  const cacheInvalidator = createCacheInvalidator({
    jobs: jobProducer,
    logger,
    clearCachedReads: (tags) => cache.invalidateGroups(cachedReadGroupsFor(tags)),
  });
  // `settings` is created below. The `player` group is read on every game list, so it is kept in Redis.
  const readPlayerSettings = async (): Promise<PlayerSettings> => {
    const { name, group, ttlSeconds } = CACHED_READS.playerSettings;
    return cache.getOrLoad(name, { ttlSeconds, group, schema: PlayerSettingsSchema }, async () =>
      PlayerSettingsSchema.parse((await settings.getGroup('player')).values),
    );
  };
  const readRatingMinimum = async (): Promise<number> =>
    (await readPlayerSettings()).ratingMinimumVotes;
  // The `games` group's player defaults: how a game without its own runtime configuration plays (P7-BE-10).
  const readRuntimeDefaults = async (): Promise<RuntimeConfig> => {
    const { name, group, ttlSeconds } = CACHED_READS.gamesSettings;
    const games = await cache.getOrLoad(
      name,
      { ttlSeconds, group, schema: GamesSettingsSchema },
      async () => GamesSettingsSchema.parse((await settings.getGroup('games')).values),
    );
    return defaultRuntimeConfigOf(games.playerDefaults);
  };
  const audit = createAuditLog({ database, hashIp });
  // The `seo` settings' trusted link hosts, refreshed before every admin write (the hook below), so a
  // settings change applies to the next save without making the sanitiser wait for Redis.
  let trustedLinkHosts: readonly string[] = [];
  const sanitizeHtml = createHtmlSanitizer({
    webOrigin: config.sites.webOrigin,
    mediaPublicBaseUrl: config.storage.mediaPublicBaseUrl,
    trustedLinkHosts: () => trustedLinkHosts,
  });
  const adminAuth = createAdminAuthModule({
    database,
    redis,
    redisKeys,
    logger,
    clock,
    cookie: adminCookie,
    secretBox,
    lockoutPolicy,
    audit,
    hashIp,
    emailOutbox: outbox,
    rateLimiter,
    adminOrigin: config.sites.adminOrigin,
  });
  const playerCookie = playerSessionCookie(config.cookies.webSecure);
  const playerAuth = createPlayerAuthModule({
    database,
    redis,
    redisKeys,
    logger,
    clock,
    cookie: playerCookie,
    emailOutbox: outbox,
    rateLimiter,
    webOrigin: config.sites.webOrigin,
    // `settings` is created below; this runs only when someone registers.
    readRegistrationOpen: async () =>
      RegistrationSettingsSchema.parse((await settings.getGroup('registration')).values).isOpen,
  });
  registerAdminGuard(app, { authenticator: adminAuth.sessions, cookie: adminCookie });
  registerPlayerGuard(app, { authenticator: playerAuth.sessions, cookie: playerCookie });
  // After both guards: it checks the CSRF token of the session they put on the request.
  registerCsrfProtection(app, config.sites);
  // Public forms (`config: { idempotency: true }`): a repeat gets the first answer, before the bot check
  // would spend a new single-use token (decision 0028 section 4).
  registerIdempotency(app, { redis, keys: redisKeys, logger });
  // Public forms (`config: { botCheck: true }`), after their body passed its schema (decision 0029).
  registerBotCheck(app, createBotChecker({ config: config.botCheck, logger }));
  // Before a signed-in admin's write (the only requests that save rich text), so the sanitiser has the
  // current list; the guard above has refused everyone else already.
  app.addHook('preHandler', async (request) => {
    if (request.adminSession === null || request.method === 'GET' || request.method === 'HEAD') {
      return;
    }
    try {
      trustedLinkHosts = (await seo.resolver.settings()).trustedLinkHosts;
    } catch (error) {
      // The last list read stays in use; links are then only marked `nofollow` too often.
      request.log.warn({ err: error }, 'Could not read the trusted link hosts');
    }
  });

  healthModule(app, { database, redis, storage: fileStorage });
  // Registers the maintenance-mode hook too, so it comes before the routes it closes.
  const settings = settingsModule(app, {
    database,
    secretBox,
    audit,
    cache,
    cacheInvalidator,
    publicUrls: fileStorage.publicUrls,
    logger,
    clock,
    emailOutbox: outbox,
    adminOrigin: config.sites.adminOrigin,
  });
  const seo = createSeo({ database, cache, publicUrls: fileStorage.publicUrls, settings });
  // Emails queued after a change was saved: never fail the request (decision 0028 section 6).
  const notifier = createEmailNotifier({
    outbox,
    readEmailSettings: async () =>
      EmailSettingsSchema.parse((await settings.getGroup('email')).values),
    logger,
  });
  seoModule(app, {
    seo,
    database,
    cache,
    publicUrls: fileStorage.publicUrls,
    settings,
    audit,
    cacheInvalidator,
    jobs: jobProducer,
    clock,
    webOrigin: config.sites.webOrigin,
    internalSecret: config.internal.secret,
  });
  adminAuth.registerRoutes(app);
  playerAuth.registerRoutes(app);
  adminUsersModule(app, {
    database,
    sessions: adminAuth.sessions,
    audit,
    emailOutbox: outbox,
    logger,
    adminOrigin: config.sites.adminOrigin,
    clock,
  });
  const faqs = faqsModule(app, { database, audit, clock, sanitizeHtml, cacheInvalidator });
  const categories = categoriesModule(app, {
    database,
    audit,
    clock,
    sanitizeHtml,
    publicUrls: fileStorage.publicUrls,
    cacheInvalidator,
    cache,
    seo: seo.resolver,
    faqs: faqs.publicFaqs,
  });
  tagsModule(app, { database, audit, clock, cacheInvalidator, seo: seo.resolver });
  const analytics = analyticsModule(app, {
    database,
    redis,
    redisKeys,
    rateLimiter,
    cacheInvalidator,
    clock,
    logger,
    readCollecting: async () => (await settings.publicSettings()).analyticsCollecting,
    countsAutomatedBrowsers: config.analytics.countsAutomatedBrowsers,
    webOrigin: config.sites.webOrigin,
    internalSecret: config.internal.secret,
  });
  const games = gamesModule(app, {
    database,
    publicUrls: fileStorage.publicUrls,
    sanitizeHtml,
    audit,
    clock,
    cache,
    cacheInvalidator,
    jobs: jobProducer,
    logger,
    internalSecret: config.internal.secret,
    readTrustedDomains: async () =>
      GamesSettingsSchema.parse((await settings.getGroup('games')).values).trustedExternalDomains,
    readRatingMinimum,
    readRuntimeDefaults,
    webOrigin: config.sites.webOrigin,
    seo: seo.resolver,
    faqs: faqs.publicFaqs,
    notifier,
    adminOrigin: config.sites.adminOrigin,
    gameKeyPrefix: config.games.keyPrefix,
    ...(externalFetch === undefined ? {} : { externalFetch }),
  });
  searchModule(app, { database, publicGames: games.publicGames, cache });
  playerLibraryModule(app, {
    database,
    publicGames: games.publicGames,
    clock,
    readRatingMinimum,
    readProgressLimit: async () => (await readPlayerSettings()).progressMaxBytes,
    voterCookie: ratingVoterCookie(config.cookies.webSecure),
    hashVoter: createVoterHasher(config.hashing.keyHex),
    recordEvent: analytics.recordEvent,
  });
  collectionsModule(app, {
    database,
    audit,
    clock,
    sanitizeHtml,
    publicUrls: fileStorage.publicUrls,
    publicGames: games.publicGames,
    cacheInvalidator,
    seo: seo.resolver,
  });
  pagesModule(app, {
    database,
    audit,
    clock,
    sanitizeHtml,
    cacheInvalidator,
    seo: seo.resolver,
    encryptionKeyHex: config.encryption.current.keyHex,
    internalSecret: config.internal.secret,
  });
  blogsModule(app, {
    database,
    audit,
    clock,
    sanitizeHtml,
    cacheInvalidator,
    seo: seo.resolver,
    publicUrls: fileStorage.publicUrls,
    encryptionKeyHex: config.encryption.current.keyHex,
    internalSecret: config.internal.secret,
  });
  navigationModule(app, {
    database,
    audit,
    clock,
    cacheInvalidator,
    cache,
    publicCategories: categories.publicCategories,
  });
  homepageModule(app, {
    database,
    audit,
    clock,
    sanitizeHtml,
    publicUrls: fileStorage.publicUrls,
    publicGames: games.publicGames,
    publicCategories: categories.publicCategories,
    cacheInvalidator,
    cache,
  });
  const readUploadsSettings = async (): Promise<UploadsSettings> =>
    UploadsSettingsSchema.parse((await settings.getGroup('uploads')).values);
  uploadsModule(app, {
    database,
    storage: fileStorage,
    jobs: jobProducer,
    audit,
    clock,
    readLimits: readUploadsSettings,
    logger,
  });
  const gameBuilds = gameBuildsModule(app, {
    database,
    storage: fileStorage,
    jobs: jobProducer,
    audit,
    cache,
    cacheInvalidator,
    logger,
    clock,
    encryptionKeyHex: config.encryption.current.keyHex,
    internalSecret: config.internal.secret,
    gameDomain: config.storage.gameDomain,
    sites: config.sites,
    readRetention: async () => {
      const games = GamesSettingsSchema.parse((await settings.getGroup('games')).values);
      return {
        keptInactiveBuilds: games.keptInactiveBuilds,
        inactiveBuildMinAgeDays: games.inactiveBuildMinAgeDays,
      };
    },
    readRuntimeDefaults,
  });
  mediaModule(app, {
    database,
    publicUrls: fileStorage.publicUrls,
    jobs: jobProducer,
    audit,
    cacheInvalidator,
    clock,
    logger,
  });
  const advertisements = advertisementsModule(app, {
    database,
    settings,
    secretBox,
    audit,
    cache,
    cacheInvalidator,
    publicUrls: fileStorage.publicUrls,
    clock,
  });
  developersModule(app, { database, audit, clock });
  submissionsModule(app, {
    database,
    storage: fileStorage,
    jobs: jobProducer,
    audit,
    notifier,
    hashIp,
    clock,
    logger,
    previewTokens: gameBuilds.previewTokens,
    draftGames: games.draftGames,
    readSettings: async () =>
      SubmissionsSettingsSchema.parse((await settings.getGroup('submissions')).values),
    readUploadsSettings,
    webOrigin: config.sites.webOrigin,
    adminOrigin: config.sites.adminOrigin,
    internalSecret: config.internal.secret,
    gameKeyPrefix: config.games.keyPrefix,
  });
  const contact = contactModule(app, {
    database,
    readContactSettings: async () =>
      ContactSettingsSchema.parse((await settings.getGroup('contact')).values),
    notifier,
    hashIp,
    clock,
    adminOrigin: config.sites.adminOrigin,
  });
  const gameReports = gameReportsModule(app, {
    database,
    notifier,
    hashIp,
    clock,
    adminOrigin: config.sites.adminOrigin,
    recordEvent: analytics.recordEvent,
  });
  const inbox = inboxModule(app, {
    database,
    countOpenContact: contact.countOpen,
    countOpenGameReports: gameReports.countOpen,
  });
  securityModule(app, { webOrigin: config.sites.webOrigin, monitor });
  const auditLogs = auditLogsModule(app, { database });
  const system = systemModule(app, { database, queues: queueInspector, clock });
  dashboardModule(app, {
    database,
    clock,
    logger,
    sources: {
      countPendingSubmissions: inbox.countSubmissionsPendingReview,
      queueCounts: async () => queueInspector.counts(),
      storageSummary: system.storageSummary,
      newestAuditEntries: async (limit) => auditLogs.newest(limit),
      adReport: async (query) => advertisements.reports.report(query),
    },
  });

  return app;
}
