# API Design

The rules every Zappyo API endpoint follows. The full list of endpoints, module by module, is in
[backend/api-design.md](./backend/api-design.md). The generated OpenAPI docs (Swagger) are the exact,
always-current reference once the API exists.

## 1. Basics

- **Style:** REST over HTTPS, JSON in and out.
- **Version prefix:** every path starts with `/v1`.
- **One contract:** each request and response is a Zod schema in `packages/validation`. Fastify uses it to
  validate, to type the handler and to generate the OpenAPI docs. Web and admin use the same schema for
  forms and for typing responses.
- **How browsers reach the API:** through the same origin as the page. The reverse proxy sends
  `https://<site>/api/*` to the API for both the public site and the admin panel, so no cross-origin setup is
  needed and login cookies stay tied to one site
  ([decision 0008](./decisions/0008-same-origin-api-through-the-proxy.md)). Next.js server code calls the API
  directly over the private network.

## 2. Three groups of endpoints

| Group | Path prefix | Who calls it | Auth |
|---|---|---|---|
| Public | `/v1/…` | Public website, anonymous visitors, registered players | None, or an optional player session |
| Admin | `/v1/admin/…` | Admin panel only | Admin session + a permission per route |
| Auth | `/v1/auth/…` (players), `/v1/admin/auth/…` (admins) | Login, logout, session, two-factor | Varies |

There is also a small set of **internal** paths under `/internal/…`, used only between our own systems
(the proxy asking the API to check a preview token or a game host; the backend asking the website to refresh
its cache). They are listed in [backend/api-design.md](./backend/api-design.md). The reverse proxy refuses
any request from the internet to `/internal/*`, and each one also checks a shared secret or runs only on the
private network.

Rules:

- Public endpoints only ever return **published** data. A draft, hidden, scheduled or archived game returns
  `404`, exactly as if it did not exist.
- Every admin route declares the permission it needs (for example `games.publish`). A route without a
  declared permission must not be mounted — this is checked at startup.
- Admin and public responses use **different schemas**. Public schemas never include internal fields
  (storage keys, scan results, internal notes, admin ids).

## 3. Resource naming

- Plural nouns, kebab-case: `/v1/games`, `/v1/admin/game-builds`.
- Nested only when the child cannot exist alone: `/v1/admin/games/{gameId}/builds`.
- Public pages look things up by slug: `/v1/games/{slug}`, `/v1/categories/{slug}`. Admin uses ids.
- **Slug rule:** lowercase words of `a–z` and `0–9` joined by single hyphens, at most 80 characters
  (`^[a-z0-9]+(?:-[a-z0-9]+)*$`). `createSlug()` in `@zappyo/utilities` makes one from a title: accents are
  removed (`Café` → `cafe`), `&` becomes `and`, apostrophes are dropped, and words are never cut in half.
  A title with no Latin letters or digits (for example only Hindi or Japanese text) gives an empty slug, so
  the admin must type one. The slug schema in `@zappyo/validation` uses the same pattern and length; a test
  checks the two agree.
- Actions that are not simple create/read/update/delete are a `POST` to a verb sub-path:
  `POST /v1/admin/games/{gameId}/publish`, `POST /v1/admin/games/{gameId}/builds/{buildId}/activate`.

| Method | Meaning | Success code |
|---|---|---|
| `GET` | Read. Never changes anything. | `200` |
| `POST` | Create, or run an action. | `201` for create, `200` for an action, `202` when work continues in a background job |
| `PATCH` | Change some fields. | `200` |
| `PUT` | Replace a whole resource or an ordered list (for example reorder). | `200` |
| `DELETE` | Remove (soft delete where the data model says so). | `204` |

## 4. Response shape

**Success — one item**

```json
{ "data": { "id": "018f3c1e-…", "title": "Car Racing", "slug": "car-racing" } }
```

**Success — a list**

```json
{
  "data": [ { "id": "…" }, { "id": "…" } ],
  "meta": { "page": 1, "pageSize": 24, "total": 312, "totalPages": 13 }
}
```

**Error**

```json
{
  "error": {
    "code": "GAME_NOT_READY",
    "message": "Game is not ready to publish.",
    "details": { "missing": ["thumbnail", "licenseConfirmed"] },
    "requestId": "req_01HZX…"
  }
}
```

- `code` is stable and machine-readable. The frontend switches on `code`, never on `message`.
- `message` is safe to show to a user.
- `details` is optional. For validation errors it is a list of `{ path, message }`.
- `requestId` appears in every response (also as the `X-Request-Id` header) and in every log line.

## 5. Status codes

| Code | When |
|---|---|
| `400` | The request is malformed or fails validation (`VALIDATION_ERROR`). |
| `401` | Not logged in, or the session expired (`UNAUTHENTICATED`); two-factor not done yet (`TOTP_REQUIRED`); wrong email or password at login (`INVALID_CREDENTIALS`). |
| `403` | Logged in but not allowed (`FORBIDDEN`), the CSRF check failed (`CSRF_FAILED`), or the feature is switched off in settings (`FEATURE_DISABLED`, group `features`, decision 0030 section 7). |
| `404` | Does not exist, or is not visible to this caller (`NOT_FOUND`); no route has this path (`ROUTE_NOT_FOUND`). |
| `409` | Conflicts with the current state: duplicate slug, publishing an already-published game, an out-of-date edit; the first request with the same `Idempotency-Key` is still running (`IDEMPOTENCY_KEY_IN_PROGRESS`). |
| `413` | Upload too large. |
| `422` | The request is valid but a business rule refuses it (`GAME_NOT_READY`). |
| `429` | Rate limit hit (`RATE_LIMITED`). Includes a `Retry-After` header. |
| `500` | Our bug (`INTERNAL_ERROR`). The body carries only a generic message and the `requestId`. |
| `503` | A dependency is down or maintenance mode is on (`SERVICE_UNAVAILABLE`, `MAINTENANCE_MODE`); the bot check's service cannot be reached (`BOT_CHECK_UNAVAILABLE`). |

Never return `200` with an error inside the body.

## 6. Lists: pagination, sorting, filtering, search

- **Pagination:** `?page=1&pageSize=24`. Default page size 24, maximum 100. Every list is paginated — there is
  no "return everything" endpoint.
- **Sorting:** `?sort=-createdAt` (minus means descending). Each endpoint lists the fields it can sort by;
  anything else is a `400`.
- **Filtering:** plain query parameters named after the field: `?status=PUBLISHED&categoryId=…`.
- **Search:** `?q=racing`.
- A list endpoint validates its whole query string with a Zod schema, like any other input.

## 7. Data formats

- **Ids:** UUID version 7 strings. They sort by creation time and are safe to expose.
- **Dates:** ISO 8601 in UTC, for example `2026-12-04T10:15:00.000Z`. Field names end in `At`.
- **JSON keys:** camelCase.
- **Missing values:** `null`, never an empty string. Optional request fields may be left out.
- **Money and big counters:** integers (smallest currency unit). Never floats.
- **Enums:** SCREAMING_SNAKE_CASE strings from [glossary.md](./glossary.md).
- **Files:** the API returns a ready-to-use `url` built from the stored key and the configured base URL.
  Clients never build storage URLs themselves, and the database never stores a full URL.

## 8. Authentication and sessions

- Login creates a server-side session and sets an **HTTP-only, Secure, SameSite=Lax** cookie.
- Admin and player sessions are completely separate: different cookie names, different tables, different
  sites. A player session can never open an admin route.
- Admin login needs a password, and a TOTP code too once the admin has turned two-factor on (it is optional
  and off by default, decision [0019](./decisions/0019-optional-admin-two-factor.md)).
- Details: [backend/auth-and-permissions.md](./backend/auth-and-permissions.md).

## 9. CSRF

Every request that changes something (`POST`, `PATCH`, `PUT`, `DELETE`) and uses a cookie session must pass
both checks:

1. The `Origin` header matches the site's own origin.
2. The `X-CSRF-Token` header matches the token tied to the session.

`GET` requests never change data.

## 10. Rate limiting

- Limits are stored in Redis and applied per IP, and per account where logged in.
- Stricter limits on: login, password reset, the submission form, the contact form, game reports, search and
  analytics ingestion.
- A blocked request gets `429` with `Retry-After`.
- Limits are configuration, not constants in code.

## 11. Idempotency and concurrency

- Public forms that create something (submissions, contact messages, game reports) require an
  `Idempotency-Key` header (a UUID). Sending the same key with the same request returns the first result;
  the same key with a different request is `422 IDEMPOTENCY_KEY_REUSED` (decision 0028 section 4, built in
  P6-BE-02). Admin upload sessions do not take one: an upload that is started twice is aborted by its
  expiry.
- Edits that could overwrite someone else's work (game edit, CMS page edit) send the `updatedAt` they loaded.
  If it no longer matches, the API answers `409 STALE_UPDATE`.
- State changes (publish, activate build, approve submission) run in a database transaction and check the
  current state first, so two admins clicking at once cannot both succeed.

## 12. Long-running work

Uploading and processing a game is never done inside a request. The pattern is:

1. `POST` creates the record and returns `202` with its id and status.
2. A background job does the work and updates the status and progress.
3. The client polls a status endpoint (`GET …/builds/{buildId}`) until the status is `READY`, `FAILED` or
   `REJECTED`.

Large files go **straight from the browser to storage** using signed multipart upload URLs that the API
issues. File bytes never pass through the API server.

## 13. Caching

- Public `GET` responses send `Cache-Control` headers suited to the data (short for lists, longer for rarely
  changing settings).
- The public website caches API data through Next.js and refreshes it on demand: when an admin publishes,
  unpublishes or edits something, the API queues a job that tells the website which cache tags to refresh.
  The tag names are defined once, in [frontend/routing-and-rendering.md](./frontend/routing-and-rendering.md),
  and used unchanged by [backend/caching.md](./backend/caching.md).
- Admin responses are always `Cache-Control: no-store`.

## 14. Documentation

- OpenAPI is generated from the Zod schemas by `@fastify/swagger`. Nobody writes it by hand.
- Every route has a `summary`, a `tags` entry (its module) and typed responses for success and errors.
- Swagger UI is served in development and staging. In production it is either off or behind admin login.

## 15. Changing the API safely

- Adding an optional field or a new endpoint is fine.
- Removing or renaming a field, or changing its meaning, is a breaking change. While web and admin are our
  only clients, change the contract, the API and both clients in the same pull request.
- If outside clients ever depend on the API, breaking changes go into a new version (`/v2`).

## 16. Checklist for a new endpoint

- [ ] Path, method and status codes follow this file.
- [ ] Request (params, query, body) and response schemas exist in `packages/validation`.
- [ ] Admin route declares its permission. Public route returns published data only.
- [ ] Rate limit considered. CSRF applies automatically to state-changing routes.
- [ ] Errors use typed errors with stable codes.
- [ ] List endpoints are paginated and have an index for their sort and filters.
- [ ] Tests: happy path, validation failure, not found, not allowed.
- [ ] Listed in [backend/api-design.md](./backend/api-design.md).
