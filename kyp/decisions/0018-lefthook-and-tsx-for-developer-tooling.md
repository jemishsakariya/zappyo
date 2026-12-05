# 0018 — Use Lefthook for git hooks and tsx to run TypeScript scripts

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | Team |
| **Affects** | `lefthook.yml`, `scripts/`, root `package.json`; [tech-stack.md](../tech-stack.md), [getting-started.md](../getting-started.md) |

## Context

The owner's sheet does not name a git-hook runner or a way to run TypeScript scripts (setup, storage
bootstrap, commit-message check). Phase 1 step P1-PL-05 needs hooks, and P1-PL-06 and P1-PL-09 need scripts.

## Decision

1. **Lefthook** runs the git hooks: a pre-commit hook that formats (Prettier) and lints (ESLint) the staged
   files, and a commit-msg hook that checks the Conventional Commits format with
   `scripts/check-commit-message.ts`. `pnpm install` installs the hooks through the `prepare` script.
2. **tsx** runs TypeScript developer scripts directly (`tsx scripts/<name>.ts`). It is a development tool
   only; apps never use it at runtime ([decision 0017](./0017-internal-packages-built-with-tsc-read-from-source-in-dev.md)).

## Why

- Lefthook is one small binary with no runtime dependencies, runs jobs in order with `stage_fixed`, and
  its config is a short YAML file that is easy to read.
- tsx runs a script with the same TypeScript and ESM rules as the rest of the code, with no build step.

## Options we considered

| Option | Why not |
|---|---|
| Husky + lint-staged + commitlint | Three packages and three configs for the same result. |
| Plain shell scripts in `.git/hooks` | Not versioned and not installed automatically. |
| `node --experimental-strip-types` instead of tsx | Does not support every TypeScript feature our code uses, and is still changing. |

## Consequences

- `pnpm install` must run once before committing, so the hooks exist.
- Hooks can be skipped with `--no-verify`; CI runs the same lint and format checks, so a skipped hook is
  still caught.

## When to revisit

If Node.js runs TypeScript fully without flags, tsx can be removed.
