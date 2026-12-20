# Plans

We plan before we code. Every piece of work is a step in a plan, and every step says how it is tested.

## How plans are organised

Zappyo is built in 8 phases. Each phase has **four plan files**:

| File | Holds |
|---|---|
| `kyp/plans/phase-N-<name>.md` | The phase overview: goal, order of work across areas, platform steps (repo, Docker, CI, proxy), end-to-end tests and exit criteria |
| `kyp/backend/plans/phase-N-<name>.md` | Detailed backend steps for the phase |
| `kyp/frontend/plans/phase-N-<name>.md` | Detailed public-website steps for the phase |
| `kyp/adminpanel/plans/phase-N-<name>.md` | Detailed admin-panel steps for the phase |

The file name is the same in all four folders.

## Roadmap

Update the status column whenever a phase changes state.

| Phase | Name | Overview | Backend | Frontend | Admin panel | Status |
|---|---|---|---|---|---|---|
| 1 | Foundation | [plan](./phase-1-foundation.md) | [plan](../backend/plans/phase-1-foundation.md) | [plan](../frontend/plans/phase-1-foundation.md) | [plan](../adminpanel/plans/phase-1-foundation.md) | Done |
| 2 | Universal Game Management | [plan](./phase-2-game-management.md) | [plan](../backend/plans/phase-2-game-management.md) | [plan](../frontend/plans/phase-2-game-management.md) | [plan](../adminpanel/plans/phase-2-game-management.md) | Done, with exceptions accepted by the owner (2026-12-19, [decision 0038](../decisions/0038-owner-launch-answers.md) point 14: Construct and Unity's decompression fallback are not verified, no build) |
| 3 | Public Gaming Experience | [plan](./phase-3-public-experience.md) | [plan](../backend/plans/phase-3-public-experience.md) | [plan](../frontend/plans/phase-3-public-experience.md) | [plan](../adminpanel/plans/phase-3-public-experience.md) | Done (2026-12-16) |
| 4 | SEO and CMS | [plan](./phase-4-seo-cms.md) | [plan](../backend/plans/phase-4-seo-cms.md) | [plan](../frontend/plans/phase-4-seo-cms.md) | [plan](../adminpanel/plans/phase-4-seo-cms.md) | Blocked (the owner's check of the structured data in Google's validators, P4-FE-03: automated requests get a bot check, so the owner runs it by hand from [../owner-launch-steps.md](../owner-launch-steps.md) section 3.2) |
| 5 | Advertising and Monetization | [plan](./phase-5-advertising.md) | [plan](../backend/plans/phase-5-advertising.md) | [plan](../frontend/plans/phase-5-advertising.md) | [plan](../adminpanel/plans/phase-5-advertising.md) | Blocked (built and tested; live AdSense and H5 Games Ads come after launch, by the owner's choice ([decision 0038](../decisions/0038-owner-launch-answers.md) point 17); the consent tool is Cookiebot, built 2026-12-19 (FE-0036) and waiting for the owner's account) |
| 6 | Developer Submission System | [plan](./phase-6-developer-submissions.md) | [plan](../backend/plans/phase-6-developer-submissions.md) | [plan](../frontend/plans/phase-6-developer-submissions.md) | [plan](../adminpanel/plans/phase-6-developer-submissions.md) | Blocked (built and tested, CI green 2026-12-16; real email delivery waits for the owner's Gmail address and app password, which the owner puts in the server's environment file: decision 0038 point 9) |
| 7 | Analytics and Administration | [plan](./phase-7-analytics-admin.md) | [plan](../backend/plans/phase-7-analytics-admin.md) | [plan](../frontend/plans/phase-7-analytics-admin.md) | [plan](../adminpanel/plans/phase-7-analytics-admin.md) | Blocked (built and tested, CI green 2026-12-17; ad revenue numbers wait for ads, which start after launch (decision 0038 point 17); the per-region consent rule for the legal review) |
| 8 | Production Hardening | [plan](./phase-8-production-hardening.md) | [plan](../backend/plans/phase-8-production-hardening.md) | [plan](../frontend/plans/phase-8-production-hardening.md) | [plan](../adminpanel/plans/phase-8-production-hardening.md) | In progress |

## Status words

| Status | Meaning |
|---|---|
| `Not started` | No work has begun. |
| `In progress` | At least one step is being worked on. |
| `Blocked` | Cannot continue. The plan says what it is waiting for. |
| `Done` | Every step is ticked, every listed test passes, docs are updated. |

A phase is `Done` only when its overview plan **and** all three area plans are `Done`.

## Step ids

Every step has an id so commits, pull requests and other docs can point to it:

```text
P<phase>-<area>-<number>        Example: P2-BE-07
```

| Area code | Area |
|---|---|
| `PL` | Platform — repo, tooling, Docker, proxy, CI, cross-app end-to-end tests (lives in the root phase plan) |
| `BE` | Backend |
| `FE` | Frontend (public website) |
| `AD` | Admin panel |

Ids never change and are never reused. If a step is dropped, strike it through and say why.

## Rules

1. **No code without a plan step.** If the work is not in a plan, add the step first.
2. **Re-check the plan when a phase starts.** Plans for later phases were written before the earlier phases
   were built. At the start of each phase, read its four plan files, correct anything the earlier phases
   changed, and note the review in the change log. Only then start coding.
3. **Every step lists its tests.** A step with no test is not finished being planned.
4. **Tick a step only when its tests pass.** Then update the plan's status and change log in the same commit
   as the code.
5. **Work in order.** Steps are listed in the order they should be built. A step lists the steps it depends on.
6. **Small steps.** A step should fit in one pull request. If it does not, split it.
7. **Plans change — openly.** When reality differs from the plan, edit the plan and write one line in its
   change log saying what changed and why. Never leave a plan that no longer matches the code.
8. **Blocked is a real status.** If a step waits on something outside the code (ad approval, a domain, a real
   game build), mark it `Blocked`, say what it waits for, and move on to the next step that is not blocked.

## Plan file template

Copy this for a new plan file.

```markdown
# Phase N — <Phase name> · <Area>

| | |
|---|---|
| **Status** | Not started |
| **Area** | Backend / Frontend / Admin panel / Platform |
| **Depends on** | <phases or steps that must be done first> |
| **Last updated** | YYYY-MM-DD |

## Goal

Two or three sentences: what exists at the end of this plan that did not exist before.

## Read first

- Links to the kyp docs someone must read before working on this plan.

## In scope / Out of scope

- **In:** …
- **Out:** … (and which phase covers it)

## Steps

### <Module or group name>

- [ ] **P<N>-<AREA>-01 — <Short title>**
  - **Do:** what to build, in plain steps.
  - **Where:** the folders and files this touches.
  - **Depends on:** step ids, or "none".
  - **Done when:** the result you can observe.
  - **Tests:** the unit / integration / end-to-end tests to write, each as one line saying the behaviour.

(repeat for each step)

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | … | Vitest |
| Integration | … | Vitest + real Postgres/Redis/Garage |
| End-to-end | … | Playwright |
| Manual checks | … | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] kyp docs updated (list them).

## Docs to update when this plan is finished

- …

## Blocked items

| Step | Waiting for | Since |
|---|---|---|

## Change log

| Date | Change |
|---|---|
| YYYY-MM-DD | Plan created. |
```
