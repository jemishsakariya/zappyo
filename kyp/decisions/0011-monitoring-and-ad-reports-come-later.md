# 0011 — Start with structured logs; add monitoring and ad revenue reports later

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | All apps, Phase 5, Phase 7, Phase 8 plans; [deployment.md](../deployment.md) |

## Context

The spec asks for error tracking, metrics and ad revenue reporting. The owner's sheet lists what to skip at
launch and when to bring each item back.

## Decision

These are deliberately **not** built in the early phases:

| Skipped for now | Use instead | Build when |
|---|---|---|
| Monitoring stack (Sentry, OpenTelemetry, Grafana) | Fastify's built-in Pino structured logs | Before public launch (Phase 8), or once real traffic arrives |
| Ad revenue reports | Nothing — wait | After AdSense and H5 Games Ads approve the site |
| Our own analytics pipeline (ClickHouse) | PostgreSQL with daily summary tables | When event volume slows PostgreSQL down |
| Elasticsearch or Meilisearch | PostgreSQL full-text search ([0009](./0009-postgres-full-text-search-first.md)) | Once the catalogue reaches thousands of games |
| Microservices and Kubernetes | Modular monolith on one server ([0002](./0002-modular-monolith-in-a-monorepo.md), [0010](./0010-single-server-docker-compose-at-launch.md)) | When one part clearly needs to scale alone |

## Why

- Each skipped item costs time and server resources before it has any value.
- Revenue reports cannot be built or tested without approved provider accounts — and the spec forbids
  showing invented revenue data.
- Structured logs with request ids are enough to find problems during development.

## Consequences

- From the first day, logs are structured and carry a request id or job id, so adding error tracking later
  is wiring, not rework.
- The ads data model includes the reporting tables' place in the design, but the reporting steps in the
  Phase 5 and Phase 7 plans are marked `Blocked` until providers approve the site.
- Error tracking and alerts are on the launch checklist. We do not go public without them.
- The admin dashboard shows "not available yet" for revenue, never placeholder numbers.

## When to revisit

Each item has its own trigger in the table above.
