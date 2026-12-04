# 0010 — Launch on one server with Docker Compose

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | Infrastructure; [deployment.md](../deployment.md) |

## Context

The platform needs to go live at a sensible cost and be simple to operate, while staying able to grow.

## Decision

Zappyo launches on **one VPS** (DigitalOcean Bangalore or Hetzner) running everything with **Docker
Compose**, with **Cloudflare** in front of every domain. The server has enough disk, or attached block
storage, for game files.

No Kubernetes, no multi-server cluster, no managed database at launch.

## Why

- Enough to launch; cheap and easy to understand.
- Cloudflare serves cached game files, so the server is not handling every download.
- Docker Compose is the same tool used for local development, so production is familiar.
- Docker images run anywhere — there is no lock-in to one host.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| One VPS + Docker Compose (chosen) | Simple, cheap, portable | One machine is a single point of failure |
| Kubernetes | Self-healing, scales out | Much more to learn and run than the traffic needs |
| A platform-as-a-service | Little operations work | Cost grows fast; less control over game hosting headers |

## Consequences

- If the server fails, the site is down until it is restored. **Backups and a tested restore are essential**
  and the recovery targets are written in [deployment.md](../deployment.md).
- Apps are written stateless from the start, so adding servers later is configuration, not a rewrite.
- The growth path is documented in [architecture.md](../architecture.md#11-growing-later).

## When to revisit

When there is real traffic: move the database to a managed service first, then add app servers. Also revisit
if an outage would cost more than a second server.
