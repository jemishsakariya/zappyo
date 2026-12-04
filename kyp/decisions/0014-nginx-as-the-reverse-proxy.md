# 0014 — Use Nginx as the reverse proxy

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner |
| **Affects** | `infrastructure/proxy`, Docker Compose, [deployment.md](../deployment.md) |

## Context

The tech stack sheet allows "Nginx or Caddy" for the reverse proxy. One must be chosen before any proxy
configuration is written, because the two are configured in completely different ways.

## Decision

The reverse proxy is **Nginx**, in local development and in production.

## Why

- The owner chose it.
- The original spec also names Nginx and asks for Nginx configuration with Unity WebGL hosting headers.
- It does everything the design needs: routing by host name, wildcard game hosts, exact control of
  `Content-Type` and `Content-Encoding` for pre-compressed Unity files, switching compression off per
  location, and asking the API before serving a request (`auth_request`) for preview hosts and game documents.
- It is the most widely documented choice, so any future developer or host will know it.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Nginx (chosen) | Very widely used; precise header and compression control; `auth_request` | Configuration is more verbose; origin certificates are set up by hand |
| Caddy | Short configuration; automatic certificates | Less common; fewer examples for Unity WebGL headers |

## Consequences

- Proxy configuration lives in `infrastructure/proxy/` as Nginx config files, the same files for development
  and production with different environment values.
- Behind Cloudflare we use a Cloudflare origin certificate, so Caddy's automatic certificates would not have
  been needed anyway.
- The game header table in [deployment.md](../deployment.md) is covered by an automated test, so a mistake in
  the Nginx config is caught.

## When to revisit

Not expected. If the proxy is ever replaced, the automated header and security-header tests define what the
replacement must do.
