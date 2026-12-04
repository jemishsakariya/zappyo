# 0001 — The tech stack sheet is the source of truth for technology

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner |
| **Affects** | Everything; [tech-stack.md](../tech-stack.md) |

## Context

The project has two input documents. The original spec recommends a stack (NestJS, Jest plus Vitest, generic
S3 storage, monitoring from the start). The owner's tech stack sheet, written later, makes different and
more specific choices. The two cannot both be followed.

## Decision

The owner's tech stack sheet wins wherever it differs from the original spec. Its content is kept in
[tech-stack.md](../tech-stack.md), and the original file is kept in
[reference/Zappyo_Tech_Stack.xlsx](../reference/Zappyo_Tech_Stack.xlsx).

For everything the sheet does not cover — features, security rules, SEO, phases — the original spec still
applies.

## Why

- The owner said so directly: "we will follow the tech that I shared in the sheet."
- The sheet is the more recent and more deliberate document; it gives a reason for every choice.
- The spec itself allows changes: "use the following stack unless there is a technically justified better
  alternative."

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Follow the sheet (chosen) | One clear source; matches the owner's wishes | Some spec items (Jest, NestJS) are dropped |
| Follow the spec | Matches the original text | Ignores the owner's later decision |
| Mix case by case | Flexible | Endless arguments; inconsistent result |

## Consequences

- The differences are listed once, in [tech-stack.md](../tech-stack.md), so nobody is surprised.
- Each notable difference has its own decision record (0003, 0004, 0011).
- Changing the stack later needs a new decision record and an update to `tech-stack.md`.

## When to revisit

Only if the owner provides a newer stack document.
