# Conventions

How we write code in Zappyo. The goal: **any person who opens a file can understand it without asking
someone.** These rules apply to every app and package. Area docs add detail:
[frontend](./frontend/conventions.md), [backend](./backend/conventions.md),
[adminpanel](./adminpanel/conventions.md).

## 1. Readability comes first

1. **Use plain, full names.** `publishedGames`, not `pg` or `data2`. A name says what the thing *is* or *does*.
2. **One function, one job.** If you need the word "and" to describe a function, split it.
3. **Keep functions short.** Aim for under 40 lines. Keep files under about 300 lines; split when they grow.
4. **Return early.** Handle the error or the special case first, then write the main path without nesting.
5. **No clever code.** Prefer five clear lines over one tricky line. No nested ternaries.
6. **No magic values.** Give numbers and strings a name: `const MAX_UPLOAD_SIZE_BYTES = …`.
7. **Comments explain why, not what.** The code shows what happens. A comment says why it has to be this way,
   what would break otherwise, or links to the decision record.
8. **Every exported function, type and component has a one-line doc comment** saying what it is for.
9. **Delete dead code.** No commented-out blocks. Git remembers.
10. **Same problem, same solution.** Before writing something, look for how it is already done and do it the
    same way. If the existing way is wrong, change it everywhere.

```ts
// Good: reads like a sentence, each step has a name.
export async function publishGame(gameId: string, adminId: string): Promise<Game> {
  const game = await gameRepository.findById(gameId);
  if (!game) throw new NotFoundError('NOT_FOUND', 'This game does not exist.');

  const missing = findMissingPublishRequirements(game);
  if (missing.length > 0) throw new BusinessRuleError('GAME_NOT_READY', 'This game is not ready to publish.', { missing });

  return gameRepository.markPublished(gameId, adminId);
}
```

## 2. TypeScript

- `strict` mode is on everywhere. Also on: `noUncheckedIndexedAccess`, `noImplicitOverride`,
  `exactOptionalPropertyTypes`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`
  (write `import type` for type-only imports). The settings live in `packages/config/tsconfig/base.json`.
- **Never use `any`.** Use `unknown` and narrow it. If a library forces `any`, wrap it in one small typed function.
- Do not use `as` casts to silence errors. Validate with Zod instead.
- Do not use non-null `!`. Check the value.
- Shared types come from Zod schemas with `z.infer`. Do not write the same shape twice.
- Prefer `type` for data shapes and unions; use `interface` only for things meant to be implemented (adapters).
- Use string-literal unions or `as const` objects, not TypeScript `enum`.
- Exported functions have explicit return types.
- Use `async/await`. Never leave a promise unhandled.

## 3. Naming

| Thing | Style | Example |
|---|---|---|
| Files and folders | kebab-case | `game-builds.service.ts`, `game-card.tsx` |
| React components | PascalCase name, kebab-case file | `GameCard` in `game-card.tsx` |
| Variables and functions | camelCase | `activeBuild`, `publishGame()` |
| Types and Zod schemas | PascalCase; schemas end in `Schema` | `Game`, `CreateGameSchema` |
| Constants | SCREAMING_SNAKE_CASE | `MAX_ZIP_ENTRIES` |
| Booleans | Start with `is`, `has`, `can`, `should` | `isPublished`, `canPublish` |
| Functions | Start with a verb | `findGameBySlug`, `detectEngine` |
| Event handlers | `handle…` inside, `on…` as a prop | `handlePlayClick`, `onPlay` |
| React hooks | `use…` | `useFavorites` |
| Database tables | snake_case, plural | `game_builds` |
| Database columns | snake_case | `active_build_id`, `created_at` |
| Prisma models and fields | PascalCase model, camelCase field, mapped with `@@map` / `@map` | `GameBuild.activeBuildId` |
| JSON fields in the API | camelCase | `activeBuildId` |
| URL paths | kebab-case, plural nouns | `/v1/game-builds` |
| Environment variables | SCREAMING_SNAKE_CASE with an area prefix | `DATABASE_URL`, `STORAGE_ENDPOINT` |
| Permissions | `resource.action` | `games.publish` |
| Error codes | SCREAMING_SNAKE_CASE | `GAME_NOT_READY` |
| Queue and job names | kebab-case | `game-processing`, `process-build` |
| Analytics event names | snake_case | `game_launch_attempt` |
| Ad placement names | snake_case | `home_leaderboard` |

Use the words in [glossary.md](./glossary.md). Do not invent a second word for the same thing.

## 4. Structure of code

- **Feature-based folders.** Code for one feature lives together (routes, logic, tests), not spread across
  folders by technical type.
- **Layers in the backend:** route → service → repository. Routes handle HTTP only. Services hold business
  rules. Repositories hold database queries. A layer only calls the one below it.
- **Business logic never lives in a route handler or a React component.** It lives in a service (backend) or
  a hook / plain function (frontend), where it can be tested alone.
- **No hardcoded business configuration.** Categories, navigation, ad placements, limits and feature flags
  come from the database or settings, never from constants in code.
- **Imports** are ordered: Node built-ins, external packages, `@zappyo/*` packages, then local files. Use the
  package name for other packages and the `@/` alias inside an app. No `../../../`.
- **Named exports only.** The only default exports are the ones a framework or tool requires (Next.js pages
  and layouts, `*.config.*` files).

## 5. Errors

- **Never ignore an error.** No empty `catch`. Either handle it properly or let it rise.
- Throw our typed errors (`NotFoundError`, `ValidationError`, `ForbiddenError`, `ConflictError`, …). One central
  handler turns them into the API error format in [api-design.md](./api-design.md).
- Error messages shown to users are short and helpful. They never contain stack traces, SQL, file paths or
  secrets.
- Log the full error on the server with the request id, so it can be found later.
- Every screen has four states designed and built: **loading, success, empty, error.**

## 6. Validation

- **Validate every input at the edge:** API requests, form submissions, environment variables, queue job
  payloads, `postMessage` events, uploaded file metadata.
- One Zod schema per shape, in `packages/validation`, used by the form, the API route and the docs.
- Never trust data because it came from "our own" frontend.

## 7. Configuration and secrets

- All configuration comes from environment variables, read and validated once at startup in a `config`
  module. Code never reads `process.env` anywhere else.
- If a required variable is missing or wrong, the app refuses to start and says which one.
- Every variable is listed in `.env.example` with a comment. Real secrets are never committed.
- **Stored files:** the database keeps only the storage key (path) of a file, never a full URL. URLs are
  built at read time from the key and the storage settings in the environment, by `packages/storage`. See the
  storage architecture note in [backend/storage.md](./backend/storage.md).

## 8. Performance habits

- Fetch only the columns and rows you need. Always paginate lists.
- No query inside a loop (the N+1 problem). Load related data in one query.
- Slow work (file processing, email, image resizing, report building) goes to a background job.
- The game itself loads only after the visitor presses Play.
- Reserve space for images and ads so the page does not jump.
- Measure before optimising. Do not add caching without a reason and an invalidation rule.

## 9. Logging

- Use the shared Pino logger. Never `console.log` in committed code.
- Log structured objects, not sentences glued together: `logger.info({ gameId, buildId }, 'build processed')`.
- Never log passwords, session ids, tokens, full cookies or personal data.
- Levels: `error` (someone must look), `warn` (unexpected but handled), `info` (normal milestones), `debug`
  (development only).

## 10. Testing habits

Full rules are in [testing.md](./testing.md). In short:

- A plan step lists its tests. The step is done when they pass.
- Test files sit next to the code: `slug.ts` → `slug.test.ts`.
- Test names say the behaviour: `it('rejects a ZIP entry that escapes the target folder')`.
- A bug fix starts with a test that fails because of the bug.

## 11. Formatting and linting

- Prettier formats everything; ESLint checks everything. Both run on commit and in CI. Do not argue with the
  formatter; do not disable a lint rule without a comment explaining why.
- Prettier settings: 2 spaces, single quotes, semicolons, trailing commas, 100-character lines.
- Prettier does not format Markdown (`.prettierignore`), so the hand-made tables in `kyp/` stay as written.
- The pre-commit hook formats and lints staged files, and the commit-msg hook refuses a message that is not
  `type(scope): summary` ([decision 0018](./decisions/0018-lefthook-and-tsx-for-developer-tooling.md)).
  ESLint runs with `--max-warnings=0`.

## 12. Git

- **Branches:** `feature/<short-name>`, `fix/<short-name>`, `docs/<short-name>`, `chore/<short-name>`.
- **Commits** follow Conventional Commits: `type(scope): summary`.
  - Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`.
  - Scope is the app, package or area: `web`, `admin`, `api`, `worker`, `database`, `ui`, `kyp`, `infra`.
  - Example: `feat(api): add game build rollback endpoint`.
- One commit does one thing. Code, its tests and its `kyp` updates go in the **same** commit.
- A pull request links the plan step it completes and lists how it was tested.
- Never commit secrets, real game builds larger than test fixtures, or generated files.

## 13. Dependencies

- Before adding a library, check whether an existing one already does the job.
- A new library must be actively maintained, typed, and worth its size. Record notable additions in
  [tech-stack.md](./tech-stack.md).
- Pin exact versions. Update on purpose, with tests, not by accident.
- Dependabot proposes updates each week as pull requests (`.github/dependabot.yml`); a person reviews and
  merges each one, after CI passes ([decision 0037](./decisions/0037-dependency-update-pull-requests.md)).
- Outside Docker images are named by tag and digest (`node:24-alpine@sha256:…`) in the Dockerfiles and the
  production Compose files; only the development `docker-compose.yml` uses plain tags.

## 14. Accessibility and text

- Use semantic HTML: real `<button>`, `<a>`, `<nav>`, `<main>`, headings in order.
- Everything works with the keyboard and shows a visible focus ring.
- Images have `alt` text. Icon-only buttons have an `aria-label`.
- Respect `prefers-reduced-motion`.
- UI text is plain and short. Ads are always labelled as advertisements.

## 15. Definition of done

A piece of work is done only when **all** of these are true:

- [ ] It does what the plan step says.
- [ ] Loading, success, empty and error states exist where relevant.
- [ ] Inputs are validated; errors are handled and logged.
- [ ] Tests listed in the plan step are written and pass.
- [ ] Lint, type-check and the full test suite pass.
- [ ] No `any`, no TODO placeholders for critical behaviour, no mock data standing in for real data.
- [ ] The plan step is ticked and the related `kyp` docs are updated.
