# 0017 — Internal packages are compiled with `tsc`; tools read their source through a custom condition

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | Team |
| **Affects** | Every package in `packages/`, `packages/config` (tsconfig and Vitest base), `turbo.json`, the Next.js apps; [folder-structure.md](../folder-structure.md), [conventions.md](../conventions.md) |

## Context

The monorepo shares code through internal packages (`@zappyo/utilities`, `@zappyo/validation`,
`@zappyo/ui`, …). Two needs pull in different directions:

- The API, the worker and production images run plain Node.js, which cannot run TypeScript files from
  `node_modules` reliably. They need compiled JavaScript.
- Tests, the type checker and developer scripts should see a change in a package at once, without a
  rebuild in between.

## Decision

1. Each internal package is compiled with `tsc -p tsconfig.build.json` into its own `dist/` folder
   (JavaScript, `.d.ts` files and source maps). ESM only, `NodeNext` module resolution, relative imports
   end in `.js`.
2. Each package's `package.json` `exports` has three conditions, in this order:

   ```json
   ".": {
     "@zappyo/source": "./src/index.ts",
     "types": "./dist/index.d.ts",
     "default": "./dist/index.js"
   }
   ```

3. The shared tsconfig (`packages/config/tsconfig/base.json`) sets `customConditions: ["@zappyo/source"]`,
   and the shared Vitest config sets the same resolve condition. So TypeScript and Vitest read the package
   **source**. `tsx` does too when it runs with `--conditions=@zappyo/source` (the apps' `dev` scripts do). `tsconfig.build.json` resets `customConditions` to `[]` so the build uses only `dist`.
4. Node.js at runtime and the Next.js apps use the `default` condition, which is the compiled `dist/`.
   Turborepo runs `^build` before `build`, `dev`, `lint`, `typecheck` and `test`, so `dist/` always exists.
5. Only the package root is exported. Deep imports into `src/` or `dist/` are refused by lint.

## Why

- **One build tool we already have.** `tsc` is required anyway for type-checking; no bundler (tsup,
  Rollup) to learn or configure for libraries.
- **Fast feedback.** Tests and type-checks see source changes immediately; no watch process is needed to
  run them.
- **Production is plain JavaScript.** Runtime never depends on a TypeScript loader.
- **The condition name is ours** (`@zappyo/source`), so it cannot clash with a condition a published
  library uses.

## Options we considered

| Option | Why not |
|---|---|
| "Just-in-time" packages (export `.ts` source only, let each app compile it) | Works for Next.js, but the API and worker would need a TypeScript loader in production. |
| A bundler per package (tsup) | Another tool and config for little gain; `tsc` output is enough for Node and Next.js. |
| TypeScript project references with `tsc --build` | Adds `references` bookkeeping in every package; the custom condition gives the same "see source" effect with less setup. |

## Consequences

- A new package copies the `package.json` `exports`, `tsconfig.json` and `tsconfig.build.json` of
  `packages/utilities`.
- After pulling changes, `pnpm build` (or any Turborepo task, which builds dependencies first) refreshes
  `dist/` for the apps.
- `dist/` is never committed.

## When to revisit

If Node.js can run TypeScript from `node_modules` natively and stably, or if build times grow enough that a
bundler would clearly help.
