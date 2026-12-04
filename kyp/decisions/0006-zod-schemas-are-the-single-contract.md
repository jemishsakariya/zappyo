# 0006 — Zod schemas are the single contract; no separate shared-types package

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) for Zod; Team for dropping `shared-types` |
| **Affects** | `packages/validation`, all apps; [api-design.md](../api-design.md), [folder-structure.md](../folder-structure.md) |

## Context

The website, the admin panel and the API must agree on the shape of every request and response. The spec's
suggested structure has two packages, `shared-types` and `validation`. Keeping a hand-written type and a
separate validation schema for the same shape means they can drift apart.

## Decision

1. Every shared data shape is defined **once**, as a Zod schema in `packages/validation`.
2. TypeScript types are **inferred** from the schema with `z.infer`. They are not written by hand.
3. The same schema is used by: the API (request validation, response typing, OpenAPI docs), admin forms
   (React Hook Form), the website's forms, settings validation and queue job payloads.
4. There is no `shared-types` package.

## Why

- One definition cannot disagree with itself.
- The sheet says it directly: "one schema checks admin forms, API requests and settings."
- A form that validates with the API's own schema shows the same errors the API would return.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Zod schemas with inferred types (chosen) | One source of truth; runtime and compile-time safety together | `packages/validation` becomes a dependency of every app |
| Separate `shared-types` and `validation` packages | Matches the spec's folder list | Two definitions per shape; they drift |
| Generate a client from OpenAPI | Works for outside clients | An extra build step; not needed while all clients are in this repo |

## Consequences

- `packages/validation` imports nothing from our other packages, so anything can depend on it.
- Schemas are organised by module, matching the API modules.
- Public and admin responses have **separate schemas**, so internal fields cannot leak by accident.
- Constants that are not data shapes (status value lists, permission names) also live in
  `packages/validation`, next to the schemas that use them.

## When to revisit

If outside developers need a typed API client — then generate one from the OpenAPI document.
