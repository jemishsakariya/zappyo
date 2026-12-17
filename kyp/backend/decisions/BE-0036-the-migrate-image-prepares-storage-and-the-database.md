# BE-0036 — The migrate image prepares storage and the database on every deploy

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P8-PL-04, P8-BE-05) |
| **Affects** | `infrastructure/migrate/`, `infrastructure/docker/migrate.Dockerfile`, `docker-compose.prod.yml`, `packages/database/src/seed/run-seed.ts`, `scripts/storage-bootstrap.ts`, `scripts/src/docker/prune-node-modules.ts`, the API and worker Dockerfiles, [../storage.md](../storage.md) section 2, [../../deployment.md](../../deployment.md) sections 3 and 9, [decision 0031](../../decisions/0031-phase-8-production-rules.md) section 3 |

## Context

Decision 0031 section 3 moved migrations into a fifth image, `migrate`, run by Compose before the API and
the worker, so those two images can drop the Prisma CLI (about 300 MB each). It left open what else the
image does. A fresh production stack needs more than the schema: Garage needs its layout, the three
buckets, website access on games and media, an access key per app and the quarantine bucket's CORS rule
for the production origins; the database needs its reference data (permissions, roles, settings, policy
pages, navigation). Locally `pnpm storage:bootstrap` and `pnpm db:seed` do this with one all-powerful key
from `.env`. Garage grants rights per bucket (read, write, owner), never per operation, so the per-operation
rights in [../storage.md](../storage.md) section 2 cannot be enforced by storage. The demo seed must never
run in production (decision 0024).

## Decision

1. **One package, `@zappyo/migrate` (`infrastructure/migrate/`), with three commands.** The image runs
   `node dist/main.js <command>`:
   - `setup` (the default, run by Compose on every deploy): prepare Garage, then `prisma migrate deploy`,
     then the reference data. Every part checks before it changes anything, so it is safe to repeat; the
     first failing part stops the run with a non-zero exit, and the API and worker do not start
     (`service_completed_successfully`).
   - `first-admin`: invite the first Super Admin (`SEED_ADMIN_EMAIL`) and print the one-time link. Run by
     hand once: `docker compose ... run --rm migrate first-admin`.
   - `status`: `prisma migrate status`, changing nothing. `pnpm docker:smoke` runs it against the local
     database on a read-only file system.
   Unknown commands, `seed-demo` included, are refused. The demo seed is not in the image.
2. **Storage keys.** `setup` creates (or keeps) one key per app, `STORAGE_API_*` and `STORAGE_WORKER_*`,
   from values in the environment file, and gives each read and write on all three buckets and owner on
   none. Both apps need read and write on every bucket for what they already do (the API deletes games
   forever and copies media originals; the worker reads quarantine and writes games and media), so a
   narrower grant would break them. Owner (bucket settings, CORS, website access) stays with the setup
   alone. The proxy has no key: it reads games and media through Garage's web endpoint (decision 0021).
3. **The CORS rule is written with a temporary owner key.** Garage applies CORS through the S3 API, which
   needs an owner key. `setup` creates a key named `zappyo-setup-<time>`, makes it owner of the quarantine
   bucket only, writes the rule for `WEB_ORIGIN` and `ADMIN_ORIGIN`, and deletes the key, also when writing
   failed. No standing key can change bucket settings.
4. **The seed is shared code.** `seedReferenceData` and `seedFirstAdminWithReport`
   (`packages/database/src/seed/run-seed.ts`) are what `pnpm db:seed` and the image both run, with the same
   output lines.
5. **Garage's admin token is read only by the migrate service.** The apps never receive
   `GARAGE_ADMIN_TOKEN`.
6. **The API and worker images drop the CLI.** After `pnpm deploy`, `scripts/src/docker/prune-node-modules.ts`
   removes the packages reachable only through `prisma` and `typescript` (which `@prisma/client` names as
   optional peers): the images went from about 777 and 756 MB to about 470 and 456 MB. The migrate image
   carries the CLI, the schema engine for Alpine and the migrations.

## Consequences

- A deploy is `docker compose ... up -d --wait`: storage, schema and reference data are always ready before
  the apps start, and the setup cannot be forgotten.
- Rotating an app's storage key: change its id and secret in the environment file and redeploy; the old key
  is then removed by hand in Garage (the setup does not delete keys it does not know).
- `pnpm storage:bootstrap` uses the same Garage code with the one local key as owner.
- [../storage.md](../storage.md) section 2's table now says what each key is granted and what the code
  limits itself to.
