# Zappyo — instructions for AI assistants

**Before you write or change any code, read [`kyp/README.md`](./kyp/README.md) and follow it.**

`kyp` ("know your project") is this project's memory. It holds what Zappyo is, how it is built, every
important decision, and the step-by-step plan for each phase.

## The rule

For every piece of work: **read → plan → code → test → update kyp.**

1. **Read** `kyp/README.md`, then the docs for the area you will touch
   (`kyp/frontend`, `kyp/backend` or `kyp/adminpanel`), then the current phase plan in `kyp/plans/`.
2. **Plan.** Find the plan step that covers the work. If there is none, add the step — with its tests — to
   the plan before coding.
3. **Code** following `kyp/conventions.md` and the area conventions. Code must be easy for any person to read.
4. **Test.** Write and run the tests the plan step lists. A step is done only when they pass.
5. **Update kyp in the same commit:** tick the step, update the plan status and change log, update every doc
   your change made out of date, and add a decision record for any important technical choice.

## Never

- Never start coding a phase before reading its four plan files and reviewing them against the current code.
- Never choose a technology that is not in `kyp/tech-stack.md` without a decision record.
- Never mark something done that is not tested, or verified that was not really run.
- Never leave code and `kyp` disagreeing.

## Where things are

| Need | File |
|---|---|
| What the project is | `kyp/project-understanding.md` |
| Technology choices | `kyp/tech-stack.md` |
| How parts connect | `kyp/architecture.md` |
| Where files go | `kyp/folder-structure.md` |
| How to write code | `kyp/conventions.md` |
| API rules | `kyp/api-design.md` |
| Security | `kyp/security.md` |
| Testing | `kyp/testing.md` |
| Decisions | `kyp/decisions/` |
| Plans and current status | `kyp/plans/README.md` |
| The look of the public site | `kyp/frontend/ui-ux-design-system.md`, `kyp/frontend/prototype-reference.md` |
| The owner's original inputs | `kyp/reference/` |
