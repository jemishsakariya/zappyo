# Local reverse proxy (Nginx)

The `proxy` service in `docker-compose.yml` serves, on `http://localhost:8080`, the game, preview and media
hosts of the production proxy (`production/`), with the same rules:

| Host | Path | Served from |
|---|---|---|
| `{gameKey}.games.localhost:8080` | `/{buildId}/<path>` | `zappyo-games` → `games/{gameKey}/builds/{buildId}/<path>` |
| `preview-{key}.games.localhost:8080` | `/{token}/{buildId}/<path>` | The folder the preview check names in `X-Zappyo-Preview-Prefix`: `games/{key}/builds/{buildId}/<path>` for a game build, `submissions/{submissionId}/builds/{buildId}/<path>` for a developer submission's private preview (P6-BE-09) |
| `localhost:8080` | `/media/<key>` | `zappyo-media` → `media/<key>` (never an `original.*` file) |

Read first: [BE-0007](../../kyp/backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md)
(why the proxy serves game files and gates pages and previews), [decision 0021](../../kyp/decisions/0021-proxy-reads-files-through-the-garage-web-endpoint.md)
(why it reads them through Garage's web endpoint), and
[kyp/backend/storage.md](../../kyp/backend/storage.md) section 6.

## Files

| File | What it is |
|---|---|
| `nginx.conf` | The main configuration: logs, no compression, and the one include below |
| `templates/zappyo.conf.template` | The three servers above. The image fills in `${...}` from the environment at start |
| `templates/*.inc.template` | Pieces several servers and locations share: the game maps and cache (`game-maps`), the inside of a game host and of a preview host (`game-host`, `preview-host`), the media locations (`media-locations`), game file headers, per-game page headers, the API check request, the error answers. The production configuration includes the same files |
| `production/` | The production and staging proxy (P8-PL-04, [kyp/deployment.md](../../kyp/deployment.md) section 4): `nginx.conf`, `zappyo.conf.template` (every host, TLS; every host one label under `ZAPPYO_DOMAIN`, games `{GAME_KEY_PREFIX}…` hosts, staging named by `ZAPPYO_SITE_HOST` and `ZAPPYO_HOST_PREFIX`, [decision 0039](../../kyp/decisions/0039-game-hosts-one-label-under-zappyo-games.md); `scripts/src/proxy/production-hosts.test.ts` checks which block answers each name), `snippets/` (refused paths, HSTS, the headers passed to the apps), `cloudflare-ips.conf` (refreshed with `pnpm proxy:cloudflare-ips`). Mounted by `docker-compose.prod.yml`; checked by `pnpm prod:check` |
| `test/` | Integration tests (`pnpm --filter @zappyo/proxy test:integration`). The header test also runs against the production stack or staging (`GAME_HEADERS_TEST_BASE_URL`, and `GAME_HEADERS_TEST_CONNECT_TO` to connect to another address) |

Settings, all set in `docker-compose.yml`:

| Variable | Meaning |
|---|---|
| `PROXY_GAME_DOMAIN` | The game domain without its port (`games.localhost`) |
| `PROXY_GARAGE_WEB_UPSTREAM`, `PROXY_GARAGE_WEB_ROOT_DOMAIN` | Garage's web endpoint and the domain its bucket hosts end in |
| `PROXY_API_UPSTREAM` | Where the API listens: `host.docker.internal:4000`, the API started with `pnpm dev` on your machine |
| `API_INTERNAL_SECRET` | Sent with every check, so the API knows the call comes from the proxy |
| `STORAGE_BUCKET_GAMES`, `STORAGE_BUCKET_MEDIA` | The bucket names |

## Rules it enforces

- Only `GET` and `HEAD` (anything else is `405`). `/internal/*` is `404` on every host.
- The object key is built from the host and the path. A path with a `.` or `..` segment, an encoded `/`
  or `\`, a raw `\`, or that ends in `/` is refused, so a request cannot leave its build folder. Only the
  path is looked at, not the query string, where a signed upload's address carries an encoded `/`
  (`X-Amz-Credential`).
- Stored headers pass through untouched (`Content-Type`, `Content-Encoding`, `Cache-Control`); nothing is
  compressed again. `x-amz-*` headers from storage never reach the browser.
- Every game file gets `X-Content-Type-Options: nosniff` and `X-Robots-Tag: noindex`. A file stored with
  the metadata flag `isolation: on` also gets `Cross-Origin-Embedder-Policy: require-corp` and
  `Cross-Origin-Resource-Policy`: `same-origin`, or `cross-origin` on the build's HTML document, which the
  website's isolated game page frames from another site
  ([FE-0035](../../kyp/frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md)).
- Media files (`/media/`) get `Cross-Origin-Resource-Policy: same-site`, so the website's isolated game
  page may show them (FE-0035). In production a location keeps its server's headers
  (`add_header_inherit merge`), so a header is added either in the server block or in its locations, never
  both: two copies of a header can be ignored by browsers. `scripts/src/proxy/production-headers.test.ts`
  checks this.
- **Game pages** (`.html`, `.htm`, `.xhtml` on a game host) are served only after the game-origin check
  says yes; the answer is cached for 5 seconds per game and build. They get `Referrer-Policy: no-referrer`
  and the headers the check returns.
- **Preview hosts**: every request needs the preview check to accept its token. Responses are
  `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. The file is read from the folder in the
  check's `X-Zappyo-Preview-Prefix` answer (`auth_request_set`), accepted by a `map` only when it is exactly
  `games/{the host's key}/builds/{the URL's build id}` or `submissions/{a uuid}/builds/{the URL's build id}`.
  Anything else (no header, another game or build, a path that climbs) reads a folder that does not exist,
  so the answer is `404`.
- Game hosts and the media host can never reach `submissions/…` or `uploads/…`: their keys are built as
  `games/{gameKey}/…` and `media/…`.

## The API checks (contract for P2-BE-19)

The proxy calls the API with `GET`, no body and no cookies:

| Check | Path | Request headers |
|---|---|---|
| Game page | `/internal/game-origin-check` | `X-Internal-Secret`, `X-Zappyo-Host`, `X-Zappyo-Game-Key`, `X-Zappyo-Build-Id`, `X-Zappyo-File-Path` |
| Preview | `/internal/preview-check` | The same, plus `X-Zappyo-Preview-Token` |

`X-Zappyo-File-Path` and the token are passed exactly as they appear in the URL (still percent-encoded).

The API answers:

| Answer | Meaning | What the browser gets |
|---|---|---|
| `204` (or `200`) | Serve it | The file, plus these response headers from the check when present: `X-Zappyo-Content-Security-Policy` → `Content-Security-Policy`, `X-Zappyo-Permissions-Policy` → `Permissions-Policy`, `X-Zappyo-Cross-Origin-Isolation: on` → `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. The preview check must also send `X-Zappyo-Preview-Prefix` (the storage folder, no leading or trailing `/`); it is never sent to the browser |
| `401` or `403` | Do not serve it (bad token or secret, disabled game, build not live) | Game host: `404`. Preview host: `403` |
| Anything else, or no answer within 5 seconds | The check failed | `503` (fails closed) |

The API answers both checks (P2-BE-19, `apps/api/src/modules/game-builds/origin-check.*`; the prefix since
P6-BE-09). **Deploy the API and this template together**: a proxy with this template and an API that does
not send the prefix serves every preview as `404` (public play is unaffected). Locally the
proxy asks the API on `API_PORT` (4000), so game pages and previews work while `pnpm dev` runs and answer
`503` when it does not.

## Tests

`test/proxy.integration.test.ts` starts a second proxy container from the same image, files and settings,
on the Compose network and a free port, with a stub of the two checks (`test/support/check-service.ts`)
instead of the API. It puts files in Garage, then checks host-to-key mapping, stored and security headers,
pre-compressed files, ranges, missing files, path tricks, the page gate (allowed, refused, failing,
cached, isolation), previews (no token, token in the wrong place, expired, another build, valid), submission
previews (served from the named folder; no prefix, another game's or build's prefix, or a climbing prefix
`404`), that submitted files are never public (game and media hosts cannot name `submissions/` or `uploads/`)
and media. Needs `docker compose up -d --wait` and `pnpm storage:bootstrap`.

The same container helper serves the end-to-end scenario
`tests/e2e/scenarios/05-admin-previews-the-game.spec.ts`. There the proxy asks the real test API (port
4101) instead of the stub, and a build preview is played in three browsers.
