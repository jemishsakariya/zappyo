# 0021 — The proxy reads game and media files through Garage's web endpoint

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | Team |
| **Affects** | `infrastructure/proxy/`, `infrastructure/garage/garage.toml`, `scripts/src/garage/bootstrap.ts`, `docker-compose.yml`; [backend/storage.md](../backend/storage.md), [deployment.md](../deployment.md), [BE-0007](../backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md) |

## Context

[BE-0007](../backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md) says the reverse proxy
serves game files straight from the `zappyo-games` bucket, and the media host does the same for
`zappyo-media`. Our buckets are private: the S3 API answers only requests signed with an access key, and
Nginx ([decision 0014](./0014-nginx-as-the-reverse-proxy.md)) cannot sign S3 requests without a scripting
module. Step P2-PL-03 had to choose how the proxy reads the files.

## Decision

1. **Garage's web endpoint** (`[s3_web]` in `garage.toml`, port 3902) serves the files to the proxy. It
   answers plain `GET` and `HEAD` requests for buckets that have **website access** turned on, chooses
   the bucket by the `Host` header (`<bucket>.web.garage.localhost` locally), and returns each object
   with the headers stored with it (`Content-Type`, `Content-Encoding`, `Cache-Control`, `x-amz-meta-*`).
2. **Only `zappyo-games` and `zappyo-media` get website access**, set by `pnpm storage:bootstrap`. The
   quarantine bucket never does: its files are unchecked uploads.
3. **Port 3902 is never published.** Only containers on the private network reach it; Compose does not
   map it to the host, and production keeps it on the internal network (P8-PL-04).
4. **The proxy builds every object key itself** from the host name and the path
   (`games/{gameKey}/builds/{buildId}/<path>`, `media/<path>`). It refuses dot segments, encoded slashes
   and backslashes before it asks Garage, and blocks media originals. Preview hosts and game pages still
   ask the API first (BE-0007).

## Why

- No code in the file path: Garage streams the bytes, Nginx passes them on, and range requests and
  stored headers work without extra work.
- No access key in the proxy, so a proxy compromise cannot write to or list a bucket.
- The rules about what may be served stay in one place we test (`infrastructure/proxy`), not in bucket
  policies, which Garage does not have.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Garage web endpoint (chosen) | Built in, read-only, no key in the proxy | Anyone on the private network can read the two buckets without a key; Garage-specific |
| Nginx signs S3 requests (njs module, as in nginx-s3-gateway) | Works with any S3 service | JavaScript inside Nginx, an access key in the proxy, more to test |
| A small Node service between Nginx and Garage | Full control | A new service in the path of every game byte, which BE-0007 avoids |
| Public-read buckets | Simple | Garage has no anonymous S3 reads, and it would expose draft builds to the internet |

## Consequences

- Anything on the private network can read game and media files without a key. That network holds only
  our own containers, and these files are the ones the proxy serves anyway (drafts are guarded by the
  preview check and by unguessable build ids).
- Moving to another S3 provider means replacing this endpoint: that provider's public-read or
  website feature behind the proxy, or the signing option above. The key layout and the proxy's rules
  stay the same.
- `garage.toml` changed: a developer with Garage already running restarts it once
  (`docker compose restart garage`) and runs `pnpm storage:bootstrap` again.

## When to revisit

When storage moves away from Garage, or if anything other than our own containers ever joins the private
network.
