# 0004 — Store files in self-hosted Garage and keep only storage keys in the database

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | `packages/storage`, `apps/api`, `apps/worker`, infrastructure; [backend/storage.md](../backend/storage.md) |

## Context

Game builds are large and are downloaded constantly. Cloud object storage charges for storage and for every
download. The owner wants no storage bill at launch, and the freedom to move to Amazon S3 later.

## Decision

1. Game files and media are stored in **Garage**, an S3-compatible storage server, self-hosted on our own
   server. Cloudflare caches in front of it.
2. **All storage access goes through one package, `packages/storage`**, which uses `@aws-sdk/client-s3` and
   is configured by environment variables. No other code imports the S3 client.
3. **The database stores storage keys (paths) only — never full URLs.** URLs are built at read time from the
   key and the configured base URL.
4. Development uses Garage in Docker — the same storage as production.

## Why

- No per-gigabyte or per-download fees while the business is starting.
- Garage is actively maintained and speaks the standard S3 protocol.
- Because only keys are stored and only one package talks to storage, moving to Amazon S3 is a configuration
  change plus one file copy — no data migration and no code changes elsewhere.
- Using the same storage locally and in production removes a whole class of "works on my machine" bugs.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Garage, self-hosted (chosen) | No storage bill; files on our own server; S3-compatible | We are responsible for disk space and backups |
| Amazon S3 or Cloudflare R2 from day one | Managed, durable | Ongoing cost; not what the owner chose |
| MinIO | Well known | Its community edition is archived |
| Plain files on disk | Simplest | No signed uploads, no multipart, hard to move later |

## Consequences

- **We must back up the Garage data.** The games live only there. See [deployment.md](../deployment.md).
- Disk usage must be watched; the server needs enough disk or attached block storage.
- Any code that builds a file URL does it through one helper. A full URL in a database column is a bug.
- Signed URLs are issued only by the API through the storage package.

## When to revisit

When disk cost or management effort exceeds the cost of managed storage, or when we need storage in more
than one region.
