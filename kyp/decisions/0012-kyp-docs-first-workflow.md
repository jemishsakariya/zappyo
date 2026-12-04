# 0012 — Docs-first workflow: read, plan, code, test, update kyp

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner |
| **Affects** | Everyone who works on Zappyo; [README.md](../README.md), [plans/](../plans/README.md) |

## Context

Zappyo is a large, long-term project that will be built over many sessions, by people and by AI assistants.
Without a shared written memory, each session would re-discover or contradict what came before, and the code
would become inconsistent.

## Decision

The `kyp` folder ("know your project") is the project's memory, and this workflow is mandatory:

1. **Read** the relevant `kyp` files before writing code.
2. **Plan** — the work must be a step in a phase plan, with its tests listed, before coding starts.
3. **Code** following the conventions.
4. **Test** — the step is done when its listed tests pass.
5. **Update kyp** in the same commit: tick the step, update the plan status, update every doc the change
   affects, and add a decision record for any important technical choice.

`kyp` has a root level for project-wide knowledge and three area folders — `frontend`, `backend`,
`adminpanel` — each with the same shape (docs, `decisions/`, `plans/`).

## Why

- The owner asked for it: plan each phase step by step first, then code, then update the related files and
  the plan status.
- Planning with tests first catches design mistakes before they cost code.
- Docs that are updated in the same commit as the code stay true. Docs updated "later" do not.
- A new person, or a new AI session, can become productive by reading instead of asking.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Docs-first with `kyp` (chosen) | Consistent, traceable, restartable work | Every change carries a small documentation cost |
| Code first, document at the end | Faster at the start | Docs go stale; decisions are forgotten |
| A wiki outside the repository | Easy to edit | Drifts from the code; not versioned with it |

## Consequences

- A root `CLAUDE.md` tells AI assistants to read `kyp/README.md` first.
- A pull request without its plan and doc updates is not finished.
- Plans for later phases are reviewed and corrected at the start of each phase, because earlier phases will
  have taught us things.
- If code and `kyp` disagree, that is a bug to fix immediately.

## When to revisit

If the documentation cost starts to outweigh its value — then simplify the docs, do not drop the workflow.
