# 0037 — Dependabot opens dependency update pull requests, and outside images are pinned by digest

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-18 |
| **Phase** | 8 (P8-PL-14) |
| **Related** | [0020](./0020-ci-with-github-actions-gitleaks-and-pnpm-audit.md), [0031](./0031-phase-8-production-rules.md) section 3, [backend/security.md](../backend/security.md) section 11, [deployment.md](../deployment.md) section 3 |

## Context

Two gaps were recorded in [backend/security.md](../backend/security.md) section 11 after P8-BE-05:

1. **Updates were made by hand.** `pnpm audit` fails CI on a known high or critical advisory, but nothing
   proposed updates before an advisory, so libraries, actions and base images aged until someone looked.
2. **Base images were named by tag.** `node:24-alpine`, `postgres:18-alpine` and the service images can point
   at a different image from one day to the next, so two builds of the same commit could differ, and a
   change of base image never went through CI or review.

## Decision

1. **Dependabot** (GitHub's built-in update service; nothing to install or host) opens update pull requests
   from `.github/dependabot.yml`, weekly on Monday, for four kinds of dependency: the pnpm workspace (the
   catalogue in `pnpm-workspace.yaml` and every `package.json`), the GitHub Actions of the workflows and of
   `.github/actions/*`, the Dockerfiles' base images, and the Compose files' service images. Minor and patch
   updates of one kind come grouped in one pull request; a major update comes alone. Commit messages start
   `build` or `ci`, as [../conventions.md](../conventions.md) section 12 asks.
2. **Every update is reviewed and merged by a person.** CI runs on each pull request like on any other
   change; nothing is merged automatically. A major update is read against its release notes first.
3. **Outside images are named by tag and digest** (`node:24-alpine@sha256:…`) in the Dockerfiles, in
   `docker-compose.prod.yml` and in the check overlays (`infrastructure/production/check/`,
   `infrastructure/backup/check/`). The tag says what it is to a reader; the digest decides what is pulled.
   Dependabot proposes the next digest of the same tag. The Dockerfiles name their base images in `FROM`
   lines directly (no `ARG` default), because Dependabot updates `FROM` lines only.
4. **One list for the CI pulls.** `infrastructure/docker/pinned-images.sh` prints the pinned images of those
   files; the CI and deploy steps that pull images ahead of a build (Docker Hub limits anonymous pulls) read
   it, so an update in a Dockerfile or Compose file needs no workflow change. A unit test
   (`scripts/src/docker/pinned-images.test.ts`) fails when an outside image there is named by tag only, or
   when the script and the files disagree.
5. The development `docker-compose.yml` keeps plain tags: it only runs on developer machines and in the
   tests, where the newest patch of a tag is wanted.

**Note (2026-12-18).** The first CI run with the pinned images showed the limit of a digest alone: Trivy
found a HIGH busybox advisory (CVE-2026-124747, fixed in Alpine's `1.38.0-r12`) in the newest
`node:24-alpine`, and no rebuilt Node image existed yet for Dependabot to propose. So the runtime stage of
each release image now starts with `apk upgrade --no-cache`, which installs the fixes Alpine has published
for its release branch since the base image was built. The base image stays pinned; only Alpine's own
security and bug-fix updates can differ between two builds of one commit, and Trivy scans each build. Image
builds therefore need Alpine's package mirror (`cdn.alpinelinux.org`). A unit test
(`scripts/src/docker/pinned-images.test.ts`) requires the upgrade in all six runtime stages.

**Note (2026-12-18, the first Dependabot run).** Among its first pull requests, Dependabot proposed
`node:25-alpine` for the release images: a Node version that is not long-term support, and not the Node 24
that [../tech-stack.md](../tech-stack.md) names. A new major version of an image (Node, PostgreSQL, Valkey,
Garage, ClamAV, nginx, Mailpit) changes the tech stack and, for PostgreSQL, the data, so it is planned with a
decision record, not merged from a weekly pull request. The docker and docker-compose entries therefore
ignore major versions; they still propose new digests, minor and patch versions. Packages and actions still
get major updates, each in its own pull request. `scripts/src/repository/dependabot.test.ts` checks the rule.

**Note (2026-12-20, the first merges).** The owner set the branch rule on `main` (ruleset `main: CI must pass`,
nine required checks, repository admins may bypass) and asked the team to merge the six Dependabot pull
requests reviewed on 2026-12-19. Point 2 still holds: each is merged at a person's request, only once its
required checks are green on the current `main` (GitHub's "Update branch", in place of `@dependabot rebase`),
as a squash merge whose title follows [../conventions.md](../conventions.md) section 12. Nothing is merged
automatically.

## Options considered

| Option | For | Against |
|---|---|---|
| **Dependabot** | Built into GitHub, which already hosts the code and CI; no app to install, no token; reads pnpm catalogues, Dockerfiles, Compose files and actions | Fewer grouping and scheduling options than Renovate |
| Renovate | Very flexible (one pull request across ecosystems, schedules, auto-merge rules) | A GitHub App to install and trust, or a self-hosted runner; more configuration to maintain |
| By hand, as before | Nothing new | Updates wait until someone looks; advisories arrive before the fix is in |
| Tags only, no digests | Rebuilds pick up base-image patches by themselves | A build can change without a commit; what CI tested is not certainly what is shipped |

## Consequences

- A security patch in a base image reaches production only through a reviewed pull request whose CI is
  green; Trivy (P8-BE-05) scans the new image in that pull request.
- The team reviews a few pull requests each week. The limit is five open npm pull requests at a time.
- Dependabot pull requests have no access to the repository's secrets (GitHub's rule), so a job that needs
  one is skipped there; none of the pull-request jobs does today.
- The docker and docker-compose updates of the same image (for example `postgres:18-alpine`, a base of the
  backup image and the database service) can come in two pull requests; merge them together.

## When to revisit

If the weekly pull requests become more than the team reviews, or if updates across ecosystems need to land
together often enough that Renovate's grouping is worth installing it.
