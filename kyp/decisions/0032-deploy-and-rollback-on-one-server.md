# 0032 — Deploy and roll back on one server

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Phase** | 8 (P8-PL-03, P8-PL-05, P8-PL-06) |
| **Related** | [0010](./0010-single-server-docker-compose-at-launch.md), [0031](./0031-phase-8-production-rules.md), [BE-0036](../backend/decisions/BE-0036-the-migrate-image-prepares-storage-and-the-database.md), [BE-0037](../backend/decisions/BE-0037-the-production-stack-is-checked-from-the-outside-before-a-server-exists.md), [deployment.md](../deployment.md), [runbooks.md](../runbooks.md) |

## Context

Decision 0031 chose GitHub Container Registry, staging as a second Compose project on the production server,
and a `migrate` image run before the apps. It left open how a release gets onto the server, how it is
checked, how it is undone, and how the server itself is prepared. There is one server and no orchestrator
(decision 0010), the owner has not chosen the provider, and the server does not exist yet, so all of it must
be testable without one.

## Decision

1. **Images.** The workflow `.github/workflows/deploy.yml` builds the five images (`web`, `admin`, `api`,
   `worker`, `migrate`) once, after CI passed on a push to `main`, with `SENTRY_RELEASE` set to the commit,
   and pushes them to `ghcr.io/<owner>/zappyo/<image>:<commit>` with the workflow's own token
   (`packages: write`). Nothing is rebuilt later: a release tag (`v*`) deploys the images of the tagged
   commit to production after checking that all five exist and that the commit is on `main`.
2. **A release is a folder plus a tag.** The server keeps `/opt/zappyo/releases/<commit>/`, holding the
   files of that commit the server needs (`infrastructure/production/release-files.txt`: the production
   Compose file, the proxy and Garage configuration and the deploy script), copied by the workflow with
   `git archive` over SSH. Each release starts with the Compose file it was built with, so a rollback also
   rolls back a changed Compose file or proxy configuration.
3. **One script does the deploy, on the server:** `infrastructure/production/deploy.sh`. It pulls the
   images, checks all five exist, runs an optional pre-deploy command (the backup, P8-PL-07), runs
   `migrate` as a one-off, starts the release with `docker compose up --wait` and then asks every app's
   readiness route. If anything fails after the apps were touched, it starts the previous release again by
   itself. It records the current and previous release in `/var/lib/zappyo/deploy/<project>.state` and every
   deploy in a history file, keeps the images of those two releases and removes older ones. Exit `0`
   deployed, `1` not deployed and the previous release runs, `2` the rollback failed too. The workflow is
   only a caller: the same script is what a person runs by hand ([runbooks.md](../runbooks.md)).
4. **Migrations are never rolled back.** A rollback starts the previous images against the newer schema;
   this is why migrations must be backward compatible ([deployment.md](../deployment.md) section 8).
   Prisma's `migrate deploy` accepts a database that has migrations its folder does not know (checked with
   Prisma 7.10.1 on 2026-12-17), so an older `migrate` image does not fail on a newer database.
5. **Staging and production share the server, not a lock-free path.** One GitHub concurrency group
   (`deploy-server`) runs one deploy at a time; on the server each project has its own lock, and image
   pruning takes a shared lock so one project never removes images the other is starting.
6. **No server yet means skipped, not red.** The deploy jobs run only when the repository has the secrets
   `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_PRIVATE_KEY` and `DEPLOY_SSH_KNOWN_HOSTS`. Without them
   the run says the deploy was skipped. Building and pushing the images also waits for the owner: it runs
   only when the repository variable `DEPLOY_PUBLISH_IMAGES` is `true` (set with the secrets, when the
   server exists), because five images per commit to a private registry would use its storage allowance
   for nothing until there is a server to deploy them to. The host key is pinned
   (`StrictHostKeyChecking yes`); there is no "accept on first use".
7. **The server is prepared by one idempotent script**, `infrastructure/production/setup-server.sh`, for
   plain Ubuntu 24.04 or later: a deploy user (SSH key only, in the `docker` group), SSH without passwords,
   ufw allowing SSH (rate-limited) and ports 80 and 443 only from Cloudflare's ranges, read from the proxy's
   `cloudflare-ips.conf` so there is one list, with the same rule in Docker's `DOCKER-USER` chain because
   Docker's published ports bypass ufw; unattended security upgrades; Docker Engine from Docker's own apt
   repository; chrony; journald and history-file limits; the block storage mounted for Garage's data and the
   worker's temp folder; and the folders and modes of `/etc/zappyo` (environment files `root:deploy 640`,
   origin key root-only, certificate readable by the worker). It runs again safely after any change.
8. **ShellCheck** checks both shell scripts in CI (it ships with GitHub's Ubuntu runners).

## Alternatives considered

| Option | Why not |
|---|---|
| Deploy over SSH with commands written in the workflow | The rollback would live in YAML that only runs in GitHub Actions: it could not be tested locally, nor run by hand the same way when GitHub is down. |
| Watchtower or another auto-updater on the server | Updates each container on its own, with no migration step first, no checking of all services together and no rollback to a known pair of releases. |
| Docker Swarm rolling updates (`docker stack deploy`) | Another orchestrator to learn and run for one server; Compose is what decision 0010 chose and what `pnpm prod:check` tests. |
| Rebuilding images for production | Production would run something staging never ran (decision 0031: the same images). |
| A blue-green pair of stacks behind the proxy | Twice the memory on one server, and the data stores cannot be doubled. The few seconds `up --wait` takes to replace a container are accepted at this size. |
| Ansible or cloud-init for the server | A new tool for one server and one script; the provider is unknown, so cloud-init is not certain to exist. The script is plain bash, checked by ShellCheck and tested in an Ubuntu container. |

## Consequences

- A merge to `main` reaches staging with no manual step once the secrets exist; a release tag reaches
  production with the same images. Without the secrets, nothing goes red.
- Replacing a container is not zero-downtime: requests can fail for a few seconds while `up --wait`
  recreates an app. Accepted for launch.
- The deploy user can run Docker, which is root on the server in effect: its SSH key is a production secret
  (a GitHub secret; rotate it like one).
- A rollback brings back the previous images and Compose file, never the previous database schema.
- Old images are removed after each deploy except the two releases a state file names; game files and data
  volumes are never touched.
- The first real deploy, a rehearsed rollback on staging, the setup script on a real server and an outside
  port scan wait for the server (Blocked in the phase plan).

## When to revisit

When the site needs zero-downtime deploys (a second app container behind the proxy), when it moves off one
server ([deployment.md](../deployment.md) section 13), or when a second person needs to deploy without SSH.
