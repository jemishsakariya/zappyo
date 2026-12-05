# KYP — Know Your Project (Zappyo)

**Read this file first. Every time. Before writing any code.**

`kyp` is the single place that explains what Zappyo is, how it is built, what was decided and why, and what
to build next. Code and `kyp` must always tell the same story.

> **Current state (update this line when it changes):** documentation only. No application code exists yet.
> The `kyp` knowledge base and the plans for all 8 phases are written, and the owner has accepted every
> decision. **Development has not started — it waits for the owner's word.** The first step will be
> Phase 1 — Foundation ([plan](./plans/phase-1-foundation.md)).

---

## 1. The working rule

Follow these steps for every piece of work, small or large. Do not skip a step.

| # | Step | What it means |
|---|------|---------------|
| 1 | **Read** | Read this file, then the docs for the area you will touch (section 3), then the plan for the phase. |
| 2 | **Plan** | Find the step in the plan that covers your work. If there is none, add it to the plan **before** coding. A plan step always says how it will be tested. |
| 3 | **Code** | Write the code the way [conventions.md](./conventions.md) and the area conventions say. |
| 4 | **Test** | Write and run the tests the plan step lists. A step is not done until its tests pass. |
| 5 | **Update kyp** | In the same commit: tick the plan step, update the plan status, and update every doc your change made out of date. If you made an important technical choice, add a decision record. |

Short version: **read → plan → code → test → update kyp.**

### What "update kyp" means in practice

| You changed… | Update… |
|---|---|
| Any planned work | The plan file: tick the step, set the status, add a line to its change log |
| An API route, request or response | [api-design.md](./api-design.md) rules if a rule changed, and [backend/api-design.md](./backend/api-design.md) |
| A database table or column | [backend/database-design.md](./backend/database-design.md) |
| A folder, package or app | [folder-structure.md](./folder-structure.md) and the area `folder-structure.md` |
| A colour, spacing value, component or screen | [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) or [adminpanel/ui-ux.md](./adminpanel/ui-ux.md) |
| A setup command, env variable or service | [getting-started.md](./getting-started.md) and `.env.example` |
| Anything about security | [security.md](./security.md) and the area `security.md` |
| A tool, library or version | [tech-stack.md](./tech-stack.md), plus a decision record if it replaces something |
| An important technical choice | A new file in the right `decisions/` folder |
| What is built, tested or blocked | The "Current state" line at the top of this file and the roadmap in [plans/README.md](./plans/README.md) |

If the code and a `kyp` file disagree, that is a bug. Fix whichever one is wrong in the same change.

---

## 2. How kyp is organised

```text
kyp/
├── README.md                  ← you are here
├── project-understanding.md   What Zappyo is and everything it must do
├── tech-stack.md              The tools we use and why (source of truth for technology)
├── architecture.md            How the parts fit together
├── folder-structure.md        Where every kind of file lives
├── conventions.md             How we write code so any person can read it
├── api-design.md              Rules every API endpoint follows
├── security.md                Threats and the protections we build
├── testing.md                 What we test, with which tool, and when
├── getting-started.md         How to run the project on your machine
├── deployment.md              How it runs in production
├── glossary.md                Words we use and what they mean
├── decisions/                 Project-wide technical decisions (one file each)
├── plans/                     Phase plans: step-by-step work with tests and status
├── reference/                 The owner's original inputs, kept unchanged
├── frontend/                  kyp for the public website   (apps/web + UI, player, SDK packages)
├── backend/                   kyp for the API and worker   (apps/api, apps/worker, database, storage)
└── adminpanel/                kyp for the admin panel      (apps/admin)
```

Each of `frontend/`, `backend/` and `adminpanel/` has the same shape as the root:

```text
<area>/
├── README.md        Start here for that area
├── *.md             Area docs (folder structure, conventions, security, …)
├── decisions/       Decisions that only affect that area
└── plans/           That area's detailed steps for each phase
```

**Root or area?** If something affects more than one area, it lives at the root. If it affects only one
area, it lives in that area's folder. Area docs may add detail to root docs but must never contradict them.

---

## 3. What to read for each kind of work

| If you are working on… | Read, in this order |
|---|---|
| Anything at all | This file → [project-understanding.md](./project-understanding.md) → [conventions.md](./conventions.md) |
| The public website | [frontend/README.md](./frontend/README.md) and the docs it lists |
| The API, worker, database or storage | [backend/README.md](./backend/README.md) and the docs it lists |
| The admin panel | [adminpanel/README.md](./adminpanel/README.md) and the docs it lists |
| Docker, Nginx, CI or servers | [deployment.md](./deployment.md) → [getting-started.md](./getting-started.md) |
| A new phase | [plans/README.md](./plans/README.md) → the phase plan → the three area plans for that phase |
| A choice between two approaches | [decisions/README.md](./decisions/README.md) — check it was not decided already |

---

## 4. Order of authority

When two sources disagree, the higher one wins:

1. What the owner says now.
2. Decision records in `decisions/` (newest accepted record wins).
3. [tech-stack.md](./tech-stack.md) — the owner's tech stack sheet.
4. The other `kyp` docs.
5. [reference/original-spec.md](./reference/original-spec.md) — the original requirements.

The tech stack sheet beats the original spec wherever they differ. See
[decisions/0001-tech-stack-sheet-is-source-of-truth.md](./decisions/0001-tech-stack-sheet-is-source-of-truth.md).

---

## 5. What the code must always be

These are the owner's standing requirements. Every plan, review and commit is checked against them.

- **Scalable** — more games and more players must not need a rewrite.
- **Easy to manage** — one clear place for each thing; small modules with one job.
- **Reliable** — errors are handled, never hidden; every feature has tests.
- **Optimised** — fast pages, lazy game loading, no wasted queries.
- **Consistent** — the same problem is solved the same way everywhere.
- **Readable by any person** — plain names, short functions, comments that explain *why*.

How to meet them is written in [conventions.md](./conventions.md).

---

## 6. Honesty rules for status

- **Implemented** means the code exists.
- **Tested** means automated tests exist and pass.
- **Blocked** means it waits on something outside the code (an ad account, a domain, a real game build).
- Never write "done" for something that is not tested. Never mark game-engine support as verified without
  running a real build of that engine.

---

## 7. Open questions for the owner

Things that still need the owner. Remove a line when it is answered and record the answer in the right doc.

| # | Still open | Needed by |
|---|----------|-----------|
| 1 | **The game domain.** The owner confirmed again that the main domain is `zappyo.games`, but has not yet named the second domain that game files are served from. It must be a separately registered domain (not `zappyo.games` and not a subdomain of it), because that separation is what stops a game from reaching the site's cookies ([decision 0005](./decisions/0005-game-isolation-subdomain-per-game.md)). The owner does **not** want the sheet's example name used (2026-12-05), so the docs write the game domain as the placeholder `<GAME_DOMAIN>` — the name of the environment variable that will hold it — until the owner names one. | Phase 8 to go live. Local development does not need it |
| 2 | **Logo files.** The owner will send them. The list of what is needed is in [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) under "Brand assets the owner supplies". | Phase 3 |
| 3 | **Game builds for testing:** Unity WebGL, Phaser, plain HTML5 Canvas, Godot, Construct. The owner will send them later. | Phase 2 |
| 4 | **Embedding permission for the external game sites.** The owner gave candidate sites; each must be checked before use. The list is in [backend/game-pipeline.md](./backend/game-pipeline.md) section 12. | Phase 2 |
| 5 | **Gmail credentials.** Gmail is the chosen SMTP server. The owner will supply the Gmail address to send from and an app password later, as environment variables — never typed into chat or committed. | Phase 6 for real sending. Development uses a local mail catcher |
| 6 | **Ad accounts.** No AdSense or H5 Games Ads account yet; the owner will arrange them later, together with the choice of a Google-certified consent tool. | Phase 5 for real ads. The ad system is built and tested without them |
| 7 | **Hosting.** Not decided. The owner will choose after the platform is built. | Phase 8 |
| 8 | **Professional legal review of the policy pages.** The team writes the pages; whether to have a lawyer check them before launch is the owner's call (recommended). | Before launch |

## 8. Answers the owner has given

A record of what was decided and where it is written down.

| Date | Answer | Recorded in |
|---|---|---|
| 2026-12-04 | The project is named **Zappyo**. | Everywhere |
| 2026-12-04 | Follow the tech stack sheet wherever it differs from the spec. | [decisions/0001](./decisions/0001-tech-stack-sheet-is-source-of-truth.md) |
| 2026-12-04 | Work on the `main` branch. | — |
| 2026-12-04 | Storage rules: Garage, environment variables, keys only in the database, URLs built at read time, easy to move. | [backend/storage.md](./backend/storage.md) |
| 2026-12-04 | The main domain is `zappyo.games`. | [architecture.md](./architecture.md), [deployment.md](./deployment.md) |
| 2026-12-04 | The brand name is Zappyo; the owner will supply the logo. | [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) |
| 2026-12-04 | Candidate sites for external iframe games. | [backend/game-pipeline.md](./backend/game-pipeline.md) section 12 |
| 2026-12-04 | Email is sent through Gmail. | [tech-stack.md](./tech-stack.md) |
| 2026-12-04 | The reverse proxy is Nginx. | [decisions/0014](./decisions/0014-nginx-as-the-reverse-proxy.md) |
| 2026-12-04 | Rich text cleaning: the team chooses — sanitize-html. | [decisions/0015](./decisions/0015-sanitize-html-for-rich-text.md) |
| 2026-12-04 | The policy pages: the team decides and writes them. | [security.md](./security.md), Phase 4 plan |
| 2026-12-04 | **All proposed decisions are accepted** (16 records, including TanStack Query). | The four `decisions/` folders |
| 2026-12-04 | Game builds, ad accounts and hosting come later. | The open questions above |
| 2026-12-04 | Do not start development yet. | The "Current state" line at the top |
| 2026-12-04 | Drop "Online Games.io" from the external game sites. | [backend/game-pipeline.md](./backend/game-pipeline.md) section 12 |
| 2026-12-04 | Gmail address and app password will be supplied later, as environment variables. | Open question 5 above |
| 2026-12-05 | Do not use the tech stack sheet's example name as the game domain. The game domain stays open and is written as `<GAME_DOMAIN>`. | Open question 1 above, [architecture.md](./architecture.md) section 2, [decisions/0005](./decisions/0005-game-isolation-subdomain-per-game.md) |
