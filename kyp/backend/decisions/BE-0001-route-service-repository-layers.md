# BE-0001 — Every module has three layers: route → service → repository

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/api` (every module), `apps/worker` (jobs call services and repositories the same way) |

## Context

Fastify gives us plugins but no opinion on how to arrange the code inside a module. We chose Fastify partly
to avoid NestJS's decorators and dependency-injection container
([decision 0003](../../decisions/0003-fastify-instead-of-nestjs.md)). Without some agreed shape, each module
would be arranged differently, business rules would end up inside route handlers, and nobody could test a
rule without starting an HTTP server and a database.

The owner asked for code that is consistent, easy to manage and readable by any person.

## Decision

Every API module is split into three layers, each in its own file, and a layer may only call the layer
directly below it:

1. **Route** (`*.routes.ts`, `*.admin-routes.ts`) — HTTP only.
2. **Service** (`*.service.ts`) — business rules and state changes.
3. **Repository** (`*.repository.ts`) — database queries. The only place Prisma is used.

Dependencies are passed as plain function arguments when the module's plugin is created. There is no
dependency-injection container.

A module talks to another module only through that module's service.

## Why

- One clear place for each kind of code. A new person knows where to look.
- Business rules can be unit tested with a fake repository, with no HTTP and no database.
- Queries are in one file per module, so slow queries and missing indexes are easy to find.
- The worker can reuse services and repositories (for example scheduled publishing uses the same
  `publishGame` function as the admin button).
- If a module is ever extracted into its own service, the border is already there.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Three layers (chosen) | Clear, testable, consistent | A little more files for very small modules |
| Handlers call Prisma directly | Fewest files, fast to start | Rules mixed with HTTP; hard to test; hard to reuse from the worker |
| Full domain-driven design (entities, aggregates, use-case classes) | Very strict borders | Too heavy for this project; harder to read for newcomers |
| NestJS-style classes with a DI container | Familiar to some | The boilerplate we chose Fastify to avoid |

## Consequences

- Very small modules still follow the shape, even when the service is a few lines. Consistency matters more
  than saving a file.
- Lint rules forbid importing Prisma outside repositories and importing another module's repository.
- Transactions are started in services and passed down to repositories as an argument.
- Mapping from database rows to API shapes lives in `*.mapper.ts`, not in routes or repositories.

## When to revisit

If a module's service grows past a few hundred lines, split the service by use case inside the module. That
does not need a new decision. Revisit this decision only if the team finds the layers getting in the way of
real work across many modules.
