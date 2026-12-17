# Backend Conventions

Backend-specific rules. They add detail to [../conventions.md](../conventions.md). Read that file first; it
covers naming, TypeScript, Git and the definition of done.

> The code examples below show the style the code follows. They are shortened examples, not copies of
> existing files (checked at the final docs pass, P8-BE-14, 2026-12-17: the names they use, such as
> `config.permission`, `runInTransaction`, the error classes and `defineJob(spec, handler)`, are the real ones).

## 1. Three layers: route → service → repository

Every request passes through three layers. Each layer has one job and only calls the layer below it
([BE-0001](./decisions/BE-0001-route-service-repository-layers.md)).

| Layer | Knows about | Must not |
|---|---|---|
| **Route** | HTTP: path, method, schemas, permission, status code | Contain business rules or call Prisma |
| **Service** | Business rules, state changes, other services | Know about `request` / `reply`, or call Prisma directly |
| **Repository** | Database queries | Decide business rules or throw HTTP-shaped errors |

```ts
// games.admin-routes.ts — HTTP only
export function registerGameAdminRoutes(app: FastifyInstance, gameService: GameService): void {
  app.post('/v1/admin/games/:gameId/publish', {
    schema: {
      summary: 'Publish a game',
      tags: ['games'],
      params: GameIdParamsSchema,
      response: { 200: dataOf(AdminGameSchema) },
    },
    config: { permission: 'games.publish' },
    handler: async (request) => {
      const game = await gameService.publishGame(request.params.gameId, request.admin.id);
      return { data: toAdminGame(game) };
    },
  });
}
```

```ts
// games.service.ts — business rules only
export async function publishGame(gameId: string, adminId: string): Promise<GameRecord> {
  return runInTransaction(async (tx) => {
    const game = await gameRepository.findByIdForUpdate(tx, gameId);
    if (!game) throw new NotFoundError('NOT_FOUND', 'Game not found.');

    const missing = findMissingPublishRequirements(game);
    if (missing.length > 0) {
      throw new BusinessRuleError('GAME_NOT_READY', 'Game is not ready to publish.', { missing });
    }

    const published = await gameRepository.markPublished(tx, gameId);
    await audit.record({ adminUserId: adminId, action: 'games.published', entityType: 'game', entityId: gameId, summary: 'Published', context }, tx);
    return published;
  }).then(async (published) => {
    // Cache refresh happens after the transaction commits, never inside it.
    await cacheInvalidator.invalidate(['games', `game:${published.slug}`, 'home', 'categories']);
    return published;
  });
}
```

```ts
// games.repository.ts — queries only
export async function markPublished(tx: Transaction, gameId: string): Promise<GameRecord> {
  return tx.game.update({
    where: { id: gameId },
    data: { status: 'PUBLISHED', publishedAt: new Date() },
    select: GAME_RECORD_SELECT,
  });
}
```

## 2. One Fastify plugin per module

- Each module exports one plugin from its `index.ts`. `app.ts` registers the plugins. Nothing else reaches
  into a module.
- The plugin creates the repository, then the service, then registers the routes. Dependencies are passed as
  plain function arguments. We do not use a dependency-injection container or decorators
  ([decision 0003](../decisions/0003-fastify-instead-of-nestjs.md)).
- Routes use `fastify-type-provider-zod`. The Zod schema validates the request, types the handler and feeds
  the OpenAPI docs. A handler never validates by hand.
- Every route has `summary`, `tags` and typed `response` schemas.
- Every admin route sets `config.permission`. A startup check refuses to boot if an admin route has none.

## 3. Typed errors and the central error handler

Throw one of these. Never throw a plain `Error` for an expected situation, and never build an error response
inside a route.

| Error class | HTTP | Typical codes |
|---|---|---|
| `ValidationError` | 400 | `VALIDATION_ERROR` |
| `UnauthenticatedError` | 401 | `UNAUTHENTICATED`, `TOTP_REQUIRED`, `INVALID_CREDENTIALS` |
| `ForbiddenError` | 403 | `FORBIDDEN`, `CSRF_FAILED`, `REGISTRATION_CLOSED`, `EMAIL_NOT_VERIFIED`, `FEATURE_DISABLED` |
| `NotFoundError` | 404 | `NOT_FOUND` (every missing record, whatever its kind), `ROUTE_NOT_FOUND` |
| `ConflictError` | 409 | `SLUG_TAKEN`, `STALE_UPDATE`, `INVALID_STATE_TRANSITION`, `ALREADY_EXISTS`, `ROLE_IN_USE`, `REDIRECT_FROM_LIVE_PAGE`, `LEGAL_REVIEW_PENDING`, `PLACEMENT_HAS_UNIT` |
| `PayloadTooLargeError` | 413 | `UPLOAD_TOO_LARGE` |
| `BusinessRuleError` | 422 | `GAME_NOT_READY`, `CATEGORY_HAS_GAMES`, `CATEGORY_HAS_CHILDREN`, `CATEGORY_TOO_DEEP`, `CATEGORY_CYCLE`, `UPLOAD_SIZE_MISMATCH`, `MEDIA_IN_USE`, `EXTERNAL_URL_INVALID`, `LAST_SUPER_ADMIN`, `SYSTEM_ROLE`, `FAVORITES_LIMIT`, `PROGRESS_NOT_SUPPORTED`, `REDIRECT_LOOP`, `BLOG_CATEGORY_HAS_POSTS`, `BLOG_AUTHOR_HAS_POSTS`, `FAQ_GROUP_FULL`, `AD_PROVIDER_INCOMPLETE`, `SYSTEM_PLACEMENT`, `BUSINESS_RULE_FAILED` |
| `RateLimitedError` | 429 | `RATE_LIMITED` |
| `ServiceUnavailableError` | 503 | `STORAGE_UNAVAILABLE`, `MAINTENANCE_MODE` (optional `retryAfterSeconds` → `Retry-After`) |

The one central error handler in `common/errors/`:

1. Turns a typed error into the error body from [../api-design.md](../api-design.md).
2. Turns a Zod failure into `VALIDATION_ERROR` with `details: [{ path, message }]`.
3. Turns known Prisma errors into typed errors (unique violation → `ConflictError`, missing record →
   `NotFoundError`).
4. Turns anything else into a `500` with a generic message and logs the full error with the request id.

Error codes are listed in one file in `packages/validation/src/common/` so web and admin can switch on them.

## 4. Transactions and state changes

- Anything that changes more than one row, or checks a state and then changes it, runs inside
  `runInTransaction()`.
- A state change (publish, activate a build, approve a submission) first reads the row **with a lock**
  (`SELECT … FOR UPDATE`) or uses a conditional update (`WHERE id = … AND status = …`) and checks that one
  row changed. Two admins clicking at once must not both succeed.
- Allowed status moves are written as one table per entity (for example `TRANSITIONS` in
  `apps/api/src/modules/games/games.publish-rules.ts`). A move
  that is not in the table throws `ConflictError('INVALID_STATE_TRANSITION')`.
- Inside a transaction: database work only. No HTTP calls, no storage calls, no queue calls. Do those after
  the commit. If a job must run only when the transaction commits, add it right after the commit and make
  the job safe to run twice.
- Counters (`plays_count`, `likes_count`) are changed with atomic increments (`SET x = x + 1`), never by
  read-then-write.

## 5. Prisma rules

- Only repositories call Prisma.
- **Select only the fields you need.** Each repository defines named `select` objects (for example
  `SUMMARY_SELECT` and `CATEGORY_REF_SELECT` in `games.public-repository.ts`) and reuses them.
- **No query in a loop.** Load related data with one query (`include`, `in: [...]`, or a join).
- **Every list is paginated** with the shared `paginate()` helper. It takes `page`, `pageSize`, a validated
  sort and returns `{ items, meta }` in the API shape.
- Sort fields are an allowlist per endpoint. Never pass a client string into `orderBy`.
- Raw SQL (`$queryRaw`) is allowed only for full-text search, locking and reports. It always uses tagged
  templates (parameters), never string concatenation.
- Soft-deleted rows are filtered in the repository, not remembered by each caller.
- Each new filter or sort needs an index. Add it in the same migration.

## 6. Configuration

- `config/config.ts` reads every environment variable once, validates it with Zod and exports a typed,
  frozen `config` object.
- No other file reads `process.env`.
- A missing or wrong variable stops the process at startup with a message that names the variable.
- Variables are grouped by prefix, for example `DATABASE_*`, `REDIS_*`, `STORAGE_*`, `API_*`, `SMTP_*`,
  `GAME_*`, `WEB_*`, `ADMIN_*`, `CLAMAV_*`, `ENCRYPTION_*`, `BOT_CHECK_*`, `SENTRY_*`, `WORKER_*`,
  `OPERATIONS_*`. There are no `SESSION_*` variables: sessions are random tokens stored as hashes, and the
  keys of signed tokens and keyed hashes are derived from `ENCRYPTION_KEY` and `HASH_KEY`.
- Limits an admin may change (upload sizes, most retention days, submission limits) live in site settings in
  the database, not in environment variables. Environment variables are for things that differ per
  deployment. Rate limits and a few retention periods are fixed in code (`DEFAULT_RATE_LIMITS`,
  [BE-0031](./decisions/BE-0031-administration-jobs-and-feature-flags.md)).

## 7. Logging and request ids

- Use the shared Pino logger. Inside a request use `request.log`, which already carries the request id.
- Every request gets a `requestId` (from `X-Request-Id` if the proxy set one, else generated). It is returned
  in the `X-Request-Id` header, put in every error body, and passed into every job the request creates.
- Log objects, then a short message: `request.log.info({ gameId, buildId }, 'build activated')`.
- The logger redacts: `authorization`, `cookie`, `set-cookie`, `password`, `token`, `secret`, `totpCode`.
- Never log request bodies of auth routes.

## 8. How a job is defined

Every job uses the `defineJob()` helper so all jobs behave the same way
([jobs-and-worker.md](./jobs-and-worker.md)).

```ts
// The spec (queue, name, payload schema, attempts, backoff, timeout, job id) lives in @zappyo/validation,
// shared with the API's producer: PROCESS_IMAGE in packages/validation/src/jobs/media-processing.jobs.ts.
export const processImageJob = defineJob(PROCESS_IMAGE, async (payload, { database, logger }) => {
  const asset = await findAsset(database, payload.mediaAssetId);
  if (asset === null || asset.status !== 'PROCESSING') return; // Safe to run twice.

  await createImageVariants(asset, logger);
});
```

Rules for every job:

1. **Validated payload.** The payload is checked with its Zod schema when the job is added and again when it
   runs. Payloads hold ids, never large data.
2. **Idempotent.** Running the same job twice gives the same result. Check the current state first.
3. **Stable job id.** Give the job an id built from what it works on (`process-build:{buildId}`) so the same
   work is not queued twice.
4. **Retries.** Recoverable failures (network, storage, database busy) are thrown and retried with
   exponential backoff. Failures that will never succeed (malicious archive, invalid ZIP) are saved on the
   record and the job ends without retry.
5. **Dead letter.** A job that used all its attempts stays in the failed set, is logged at `error` level, and
   the record it worked on is marked `FAILED` with the reason. It never disappears silently.
6. **Progress.** Long jobs report progress to the database record so the admin panel can show it.
7. **Timeout.** Every job has a maximum run time.

## 9. Storage and files

- Files are read and written only through `@zappyo/storage`. Keys are built only by its key functions.
- The database stores storage keys, never URLs
  ([decision 0004](../decisions/0004-garage-storage-with-keys-only.md)).
- File bytes never pass through the API. The API hands out signed URLs; the worker moves files.

## 10. Backend naming

| Thing | Rule | Example |
|---|---|---|
| Module folder | kebab-case, plural noun | `game-builds` |
| Module files | `<module>.<role>.ts` | `game-builds.service.ts` |
| Service functions | verb + noun | `activateBuild`, `listPublishedGames` |
| Repository functions | `find…`, `list…`, `create…`, `update…`, `mark…`, `delete…`, `count…` | `findBySlug`, `markPublished` |
| Routes registration | `register<Module>Routes`, `register<Module>AdminRoutes` | `registerGameAdminRoutes` |
| Job files | `<verb>-<noun>.job.ts` | `process-build.job.ts` |
| Job names | kebab-case verb phrase | `process-build` |
| Cache tags | The fixed list in [caching.md](./caching.md): `noun` or `noun:{slug}` | `games`, `game:car-racing` |
| Redis keys | `zappyo:{env}:{area}:{id}` | `zappyo:prod:rl:admin-login:{keyed hash of the subject}` |
| Audit actions | `resource.what_happened`, in the past tense, from the one list `AUDIT_ACTIONS` (`packages/validation/src/audit/`) | `games.published`, `auth.login.succeeded` |

## 11. Checklist before you open a pull request

- [ ] Route, service and repository each do only their own job.
- [ ] Schemas live in `packages/validation`; no hand validation.
- [ ] Admin routes declare a permission; public routes return published data only.
- [ ] State changes are transactional and safe against two requests at once.
- [ ] Lists are paginated; new filters and sorts have indexes.
- [ ] Cache tags invalidated where website data changed.
- [ ] Audit log written for admin changes.
- [ ] Unit and integration tests from the plan step pass.
- [ ] [api-design.md](./api-design.md) and [database-design.md](./database-design.md) updated.
