# 0002 — Build a modular monolith inside one monorepo

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (spec and tech stack sheet) |
| **Affects** | Whole repository; [folder-structure.md](../folder-structure.md), [architecture.md](../architecture.md) |

## Context

Zappyo has four runnable parts (website, admin panel, API, worker) and a lot of shared code (types,
validation, UI, the game SDK). We must choose how to split the backend and how to organise the repository.

## Decision

1. **One repository** (a monorepo) managed with Turborepo and pnpm. Apps live in `apps/`, shared code in
   `packages/`.
2. **One backend application** split into modules (a modular monolith), plus one worker process for
   background jobs. No microservices and no Kubernetes at launch.
3. Modules talk to each other only through their service functions, so a module can be extracted into its
   own service later.

## Why

- Both the spec and the sheet ask for this: "start with a modular monolith instead of unnecessary
  microservices."
- A small team moves fastest with one codebase, one deploy and one database transaction boundary.
- Shared packages mean the API, website and admin panel can never disagree about a type or a validation rule.
- Clear module boundaries give most of the benefit of microservices (separation, ownership) without the cost
  (network calls, distributed failures, many deployments).

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Modular monolith in a monorepo (chosen) | Simple to run, test and deploy; shared code; refactoring across apps in one change | Needs discipline to keep module boundaries clean |
| Microservices | Independent scaling and deployment | Far more infrastructure and failure modes than the traffic justifies |
| Separate repositories per app | Clear ownership | Shared types and UI need publishing and versioning; changes span several pull requests |

## Consequences

- Import rules in [folder-structure.md](../folder-structure.md) are enforced by lint, so boundaries stay real.
- One Turborepo pipeline builds and tests everything; caching keeps it fast.
- If a module must be extracted later, its service interface becomes its network API.

## When to revisit

When one part clearly needs to scale or deploy on its own — for example game processing holding up other
jobs, or analytics volume slowing the database.
