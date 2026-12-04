# 0003 — Use Fastify 5 instead of NestJS for the API

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | `apps/api`; [backend/](../backend/README.md) |

## Context

The original spec recommends NestJS. The owner's tech stack sheet chooses Fastify 5 with
`fastify-type-provider-zod` and `@fastify/swagger`.

## Decision

The API is built with **Fastify 5**. Each module is a Fastify plugin in its own folder. Requests and
responses are validated with Zod schemas through `fastify-type-provider-zod`, and `@fastify/swagger`
generates the OpenAPI documentation from those same schemas.

Fastify 6 is still in alpha and is not used.

## Why

- Fast, lightweight and widely used.
- The plugin system gives each module (games, ads, CMS…) its own folder and its own scope, which is exactly
  the modular structure we want.
- No decorators and no dependency-injection container: less hidden behaviour, so code is easier for any
  person to read and follow.
- One Zod schema validates the request, types the handler and documents the endpoint — nothing is written
  twice.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Fastify 5 + Zod (chosen) | Small, explicit, fast; schema-first; one validation library everywhere | We write our own structure conventions (they are in [backend/conventions.md](../backend/conventions.md)) |
| NestJS | Strong built-in structure; large ecosystem | Decorators and dependency injection add boilerplate and indirection; its own validation style would sit beside Zod |
| Express | Very familiar | Slower; no built-in schema validation or typing |

## Consequences

- Fastify gives less structure for free, so our own layering rule (route → service → repository) must be
  followed strictly and is checked in review.
- Things NestJS provides out of the box — guards, interceptors, modules — are small Fastify hooks and plugins
  that we write once in `apps/api/src/common`.
- A startup check makes sure every admin route declares a permission.

## When to revisit

If the team grows to the point where a heavier framework's enforced structure is worth its cost, or when
Fastify 6 is stable (as a normal upgrade, not a redesign).
