# 0020 — CI on GitHub Actions, with gitleaks for secrets and `pnpm audit` for dependencies

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | Team |
| **Affects** | `.github/workflows/ci.yml`, `.github/actions/`, `.gitleaks.toml`, `pnpm-workspace.yaml` (`overrides`); [tech-stack.md](../tech-stack.md), [testing.md](../testing.md), [security.md](../security.md), [deployment.md](../deployment.md) |

## Context

Step P1-PL-08 asks for a pull-request pipeline with a dependency audit and a secret scan.
[tech-stack.md](../tech-stack.md) already names GitHub Actions, but no tool for either check, and
[security.md](../security.md) requires both ("secret scanning in CI", "dependency audit in CI").

## Decision

1. **GitHub Actions** runs CI (`.github/workflows/ci.yml`) on every pull request and every push to `main`.
   The jobs run in parallel: checks (format, lint, type-check, unit tests, build), integration tests
   (with the coverage floors), browser tests (admin panel and website on Chromium, the end-to-end
   scenarios on every browser and phone, and on `main` the admin panel on Firefox and WebKit), Docker
   images (`pnpm docker:smoke`), and security.
   Jobs that need the services (PostgreSQL, Valkey, Garage and, since P2-PL-03, ClamAV and the proxy)
   start them from the same `docker-compose.yml` developers use, through the shared step
   `.github/actions/services`.
2. **`pnpm audit --audit-level=high`** is the dependency audit. A high or critical advisory fails CI. When
   the fix is only in a package we do not depend on directly, `overrides` in `pnpm-workspace.yaml` pins
   the fixed version, with a comment that says why and when to remove it.
3. **gitleaks** (the `ghcr.io/gitleaks/gitleaks` image, pinned to a version) scans the whole Git history
   with its built-in rules and `.gitleaks.toml`. The only allowlisted file is `.env.example`, whose values
   work only against a developer's local Docker services. Findings are redacted in the log.

## Why

- `pnpm audit` uses the lockfile we already have and needs nothing new.
- gitleaks is free, open source, widely used, runs offline from one image and needs no account. Running
  the pinned image ourselves avoids the gitleaks GitHub Action, which needs a paid licence for
  organisation repositories.
- One Compose file for laptops and CI means a test that passes locally meets the same services in CI.
  GitHub's `services:` containers cannot be given Garage's config file before the checkout.

## Options we considered

| Option | Why not |
|---|---|
| GitHub secret scanning only | A repository setting, not a CI check; it does not cover the history in the same way on every plan. It can be turned on as well |
| TruffleHog | Also good; gitleaks is smaller and its config is simpler |
| Snyk / Socket for dependencies | Need an account and send data to a third party; `pnpm audit` is enough for now |
| `services:` containers in the workflow | Garage needs its config file, which is not there before the checkout |

## Consequences

- A new advisory can turn CI red without a code change. Fix it the same day (update, or an override).
- Merging is blocked by a red check only when `main` has a branch rule that requires the CI checks. That
  is a repository setting the owner turns on (Settings, Branches).
- Pull requests run the browser tests on Chromium, plus the end-to-end scenarios on every browser and
  phone. The admin panel's own tests run on Firefox and WebKit on `main`, so a browser difference can
  show there after the merge; fix it the same day.

## When to revisit

If the repository moves to an organisation with GitHub Advanced Security, or if `pnpm audit` misses
advisories we care about.
