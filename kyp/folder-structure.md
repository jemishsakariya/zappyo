# Folder Structure

Where every kind of file lives. One repository (a monorepo) holds everything.

> **Status:** this is the target structure. Folders are created in the phase that first needs them — never
> create empty folders "for later". Update this file whenever a folder, app or package is added, renamed or
> removed.

## Top level

```text
zappyo/
├── apps/                    Things that run
│   ├── web/                 Public website            (Next.js)      → kyp/frontend
│   ├── admin/               Admin panel               (Next.js)      → kyp/adminpanel
│   ├── api/                 Backend API               (Fastify)      → kyp/backend
│   └── worker/              Background jobs           (BullMQ)       → kyp/backend
│
├── packages/                Code shared by more than one app
│   ├── database/            Prisma schema, migrations, seed, database client
│   ├── validation/          Zod schemas (API contracts) and the types inferred from them
│   ├── storage/             The one module that talks to Garage / S3
│   ├── ui/                  Shared React components and design tokens (shadcn/ui based)
│   ├── game-sdk/            The optional SDK that game developers add to their games
│   ├── game-adapters/       Game player adapters (hosted HTML5, Unity WebGL, external iframe, custom)
│   ├── ad-providers/        Ad provider adapters (AdSense, H5 Games Ads, internal promos, …)
│   ├── utilities/           Small pure helpers used by several apps (slugs, dates, formatting)
│   └── config/              Shared TypeScript, ESLint, Prettier and Tailwind configuration
│
├── infrastructure/          Everything needed to run the system
│   ├── docker/              Dockerfiles, one per app
│   ├── proxy/               Reverse proxy config (Nginx or Caddy), including game-domain headers
│   ├── garage/              Garage config and bucket setup scripts
│   └── backup/              Database and storage backup scripts
│
├── tests/
│   ├── e2e/                 Playwright tests that cross apps (admin uploads → player plays)
│   ├── load/                Load-test scripts (added in Phase 8)
│   └── fixtures/            Test game builds, sample ZIPs, malicious archives
│
├── scripts/                 One-off developer scripts (setup, seed, checks)
├── kyp/                     Project knowledge — read before coding
├── .github/workflows/       CI/CD pipelines
├── docker-compose.yml       Local development services
├── docker-compose.prod.yml  Production stack
├── .env.example             Every environment variable, with a comment, no real secrets
├── turbo.json               Turborepo task pipeline
├── pnpm-workspace.yaml      Workspace and version catalog
├── package.json             Root scripts
├── CLAUDE.md                Tells AI assistants to read kyp first
└── README.md                Short project intro that points to kyp
```

## How kyp areas map to code

| kyp folder | Code it describes |
|---|---|
| `kyp/frontend` | `apps/web`, `packages/ui`, `packages/game-sdk`, `packages/game-adapters`, `packages/ad-providers` |
| `kyp/backend` | `apps/api`, `apps/worker`, `packages/database`, `packages/validation`, `packages/storage` |
| `kyp/adminpanel` | `apps/admin` |
| `kyp` (root) | `infrastructure/`, `tests/e2e`, `scripts/`, `packages/config`, `packages/utilities`, CI, and every rule shared by all areas |

The detailed inside of each app is described in the area docs:

- [frontend/folder-structure.md](./frontend/folder-structure.md)
- [backend/folder-structure.md](./backend/folder-structure.md)
- [adminpanel/folder-structure.md](./adminpanel/folder-structure.md)

## Package names

Every workspace package is named `@zappyo/<folder-name>`:

`@zappyo/web`, `@zappyo/admin`, `@zappyo/api`, `@zappyo/worker`, `@zappyo/database`, `@zappyo/validation`,
`@zappyo/storage`, `@zappyo/ui`, `@zappyo/game-sdk`, `@zappyo/game-adapters`, `@zappyo/ad-providers`,
`@zappyo/utilities`, `@zappyo/config`.

## Who may import what

Dependencies point one way only. This keeps the system easy to reason about and stops circular imports.

```text
apps/web ─────┐
apps/admin ───┼──► packages/ui ──► packages/config
              ├──► packages/validation
              ├──► packages/utilities
apps/web ─────┼──► packages/game-adapters ──► packages/game-sdk (message types only)
              └──► packages/ad-providers

apps/api ─────┬──► packages/database
apps/worker ──┼──► packages/storage
              ├──► packages/validation
              └──► packages/utilities
```

Rules:

1. **Apps never import from other apps.** If two apps need the same code, move it to a package.
2. **Packages never import from apps.**
3. **Browser apps (`web`, `admin`) never import `database` or `storage`.** They get data only through the API.
4. **`validation` and `utilities` import nothing from our other packages.** They sit at the bottom.
5. **Only `packages/storage` imports `@aws-sdk/client-s3`.** Only `packages/database` imports Prisma.
6. A package exposes its public surface through its `src/index.ts`. Other code imports from the package
   name, never from a deep path inside it.

These rules are enforced by ESLint (set up in Phase 1).

## Why there is no `shared-types` package

The original spec lists both `shared-types` and `validation`. We keep only `validation`: every shared type is
inferred from a Zod schema (`z.infer`), so there is one definition instead of two that can drift apart. See
[decisions/0006-zod-schemas-are-the-single-contract.md](./decisions/0006-zod-schemas-are-the-single-contract.md).

## Where does a new file go?

| You are adding… | Put it in… |
|---|---|
| A page of the public site | `apps/web/app/…` |
| A piece of website logic for one feature | `apps/web/features/<feature>/` |
| A React component used by web **and** admin | `packages/ui` |
| A React component used by one app only | That app's `components/` or `features/<feature>/components/` |
| An API endpoint | `apps/api/src/modules/<module>/` |
| A request or response shape | `packages/validation/src/<module>/` |
| A database table | `packages/database/prisma/schema.prisma` + a migration |
| A background job | `apps/worker/src/<job-area>/` |
| Anything that reads or writes files in storage | A function in `packages/storage`, called from the API or worker |
| A helper with no dependencies used by several apps | `packages/utilities` |
| A test for one file | Next to the file: `thing.ts` → `thing.test.ts` |
| A test that crosses apps | `tests/e2e/` |
| A doc, plan or decision | `kyp/` |
