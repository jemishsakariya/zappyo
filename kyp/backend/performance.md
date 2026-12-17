# Backend Performance

How the backend is measured against a large catalogue, what was measured, and what was changed because of
it (Phase 8: P8-BE-06 query and index tuning, P8-BE-08 load tests). Read it before you add a public or admin
list, change a catalogue query, or add an index.

## 1. The rules

- A public read sends a **fixed number of SQL statements**, whatever the size of the catalogue or of its
  answer: tiles, pictures and badges of a page are read in one statement each, never one per game.
- A hot public query (a list page, the homepage, the game page, search, `/play`) must not **sort** or
  **score** the whole `games` table. Counting the public games of a list is the one accepted whole-table
  read (section 4.3).
- Admin reports may read a whole summary table for a long range; they are admin-only and not cached.
- Every new index has a reason in [database-design.md](./database-design.md) and comes in a new migration
  (never by editing an applied one).
- Numbers are taken on the large catalogue (section 2), never on the 40-game demo catalogue.

## 2. The large catalogue (`pnpm db:seed:large`)

`pnpm db:seed:large` writes a large, generated catalogue into a **scratch database** (default `zappyo_perf`)
next to the development database: it creates the database if it is missing, applies every migration with
`prisma migrate deploy`, writes the reference data of `pnpm db:seed`, then the catalogue. PostgreSQL makes
the rows itself (`INSERT … SELECT` over `generate_series`, `packages/database/src/testing/large-catalogue.ts`),
so the default catalogue takes about 25 seconds.

| Option | Default | What it does |
|---|---|---|
| `--database <name>` | `zappyo_perf` | The scratch database: `zappyo_` and then `a-z`, `0-9` or `_`. Never the database of `DATABASE_URL`, never the test database or its copies (`zappyo_test`, `zappyo_test_…`), never with `NODE_ENV=production`. |
| `--games <n>` | `5000` | Number of games (1 to 200,000). |
| `--days <n>` | `365` | Days of analytics summaries, ending yesterday (1 to 1,100). |
| `--fresh` | off | Drops the scratch database first and writes a new catalogue. Without it, a database that already holds games is left as it is. |
| `--pictures` | off | Uploads 16 small drawn pictures (8 hues, 128 and 512 pixels wide) to the media bucket under `media/2026/01/large-catalogue/`; every game's icon and thumbnail point at one of them, so tiles show images. Needs Garage. |
| `--admin-session` | off | Opens a 12-hour session for the load-test admin (`load-test@zappyo.invalid`, super admin, no password) and prints `ADMIN_SESSION_TOKEN=…`, the value of the admin cookie (`zappyo_admin` on `http://` origins). The k6 admin script (section 6) and the admin panel's large-catalogue check use it. It works only on the scratch database. |
| `--drop` | off | Only drops the scratch database. |

Examples:

```bash
pnpm db:seed:large                                  # 5,000 games, a year of summaries, into zappyo_perf
pnpm db:seed:large -- --fresh --games 20000 --days 90
pnpm db:seed:large -- --pictures --admin-session    # pictures for the admin panel, a session for k6
pnpm db:seed:large -- --drop                        # remove zappyo_perf when done
```

To point an app at it, start it with `DATABASE_URL` naming the scratch database (the script prints the URL
with the password hidden), and give it its own Redis database number (for example `REDIS_URL=…/7`) so its
cached reads never mix with the development site's.

**What the default catalogue holds** (2026-12-17, 255 MB on disk; the catalogue is random but repeatable,
`setseed(0.42)`): 60 categories in three levels (some hidden), 400 tags (some hidden), 5,000 games (86 %
published, the rest draft, scheduled, unpublished, archived, a few in the bin or disabled, about 1 in 100
featured; 90 % uploaded builds with runtime settings, 10 % external URLs), 5,957 builds (about 20 % of
games have older versions whose files are deleted), 10,000 pictures and their game links, 14,811 category
and 19,729 tag links, 20 collections with 743 games, and for every day 480,705 game, 58,400 site, 31,691
category and 36,500 search-query summary rows over the year (finalised rollup days). Play counts follow a
power law, so a few games have most of the plays, as on a real site.

The integration test (section 3.2) and the admin panel's large-catalogue check use the same code
(`seedLargeCatalogue`, `seedLargeCatalogueAt` from `@zappyo/database/testing`).

## 3. How the queries are read

### 3.1 Every plan of every endpoint

The plans were read with PostgreSQL's `auto_explain`, set on the scratch database only, so every statement
the API sends is written to the PostgreSQL log with its real plan, row counts and buffers:

```sql
ALTER DATABASE zappyo_perf SET session_preload_libraries = 'auto_explain';
ALTER DATABASE zappyo_perf SET auto_explain.log_min_duration = 0;
ALTER DATABASE zappyo_perf SET auto_explain.log_analyze = on;
ALTER DATABASE zappyo_perf SET auto_explain.log_buffers = on;
-- when done:
ALTER DATABASE zappyo_perf RESET ALL;
```

The API ran on `zappyo_perf` with an empty Redis database, and each endpoint was called twice (the second
call measured: warm buffers, the cache cleared before). For each endpoint the pass counted the statements,
their total time, the buffers they touched (`shared hit + read`) and the tables read by a sequential scan.
**Buffers are the number to compare:** the machine is shared, so times move by a factor of two between runs,
while buffers do not move at all.

### 3.2 The seeded-data test

`apps/api/test/integration/large-catalogue.integration.test.ts` seeds 2,000 games and 60 days of summaries
into its own test database and calls 26 main public and admin reads through the real app with a client that
counts statements (`createQueryCountingClient`), Redis left out so every read reaches the database. For each
read it asserts the statement count is at most today's number (the counts include the settings, maintenance
and session reads every request makes) and that the second call answers within a generous time limit (300
ms to 2 s), so a new query per row or a plan that falls over fails in CI. It does not replace reading plans:
a slower plan that stays under the time limit only shows in buffers (section 3.1).

## 4. What was measured (P8-BE-06, 2026-12-17)

### 4.1 Before and after

On the default catalogue (5,000 games, a year of summaries), after `VACUUM (FULL, ANALYZE)`. "Before" is main
at f34258a; "after" adds migration `20261217140000_add_performance_indexes` and the new related-games query.

| Endpoint | Statements | Buffers before | Buffers after | Time before → after (ms, one run) |
|---|---|---|---|---|
| `GET /v1/games/{slug}/related` | 16 | 53,564 | 1,569 | 340 → 3 |
| `GET /v1/homepage` | 18 | 2,915 | 1,735 | 37 → 8 |
| `GET /v1/games?sort=rated` | 6 | 2,812 | 1,692 | 32 → 23 |
| `GET /v1/admin/dashboard` | 16 | 10,905 | 9,704 | 82 → 96 |

Unchanged and accepted (after):

| Endpoint | Statements | Buffers | Time (ms) | Why it is accepted |
|---|---|---|---|---|
| `GET /v1/games` (popular, new, trending, page 1) | 6 | 1,692–2,050 | 15–25 | Section 4.3: the count of public games. The first page of each order is cached in Redis. |
| `GET /v1/games?sort=popular&page=40` | 6 | 2,819 | 27–35 | A deep page walks the order index to its offset; still under 3,000 buffers. |
| `GET /v1/games?category=…` | 6 | 3,530 | 5 | Driven by `game_categories (category_id, game_id)`: grows with the category, not the catalogue. |
| `GET /v1/games?tag=…` | 6 | 912 | 2 | Driven by `game_tags (tag_id, game_id)`. |
| `GET /v1/games?device=PHONE` | 6 | 2,021 | 26–62 | Device filter on `games.supported_devices` and the runtime settings; same count as the plain list. |
| `GET /v1/games/{slug}` | 16 | 79–85 | 1–4 | Index lookups only. |
| `GET /v1/games/{slug}/play` | 10 | 54 | 1 | Index lookups only. |
| `GET /v1/search?q=puzzle` | 7 | 2,149 | 42–51 | The GIN index on `search_vector` finds the matches; ranking reads only them. |
| `GET /v1/search/suggestions` | 7 | 445 | 1 | Trigram index on `title`. |
| `GET /v1/collections/{slug}` | 10 | 1,702 | 7–12 | The collection's games, then the same tile read as a list. |
| `GET /v1/seo/sitemap/games` | 2 | 27,022 | 58–63 | 4,086 rows, one picture lookup per row inside one statement: linear in the public games, read by crawlers, cached by the website. |
| `GET /v1/admin/games` (any sort, search, status) | 13 | 2,145–2,399 | 22–51 | Admin only: a sequential scan and sort of `games` is faster than an index at this size. |
| Analytics reports, a year (`overview`, `games`, `categories`, `devices`, `traffic-sources`) | 1–2 | 12,758–13,344 | 210–670 | Admin only, not cached: a year is 480,705 summary rows, read once. A month (`games`) is 5,970 buffers, 50–80 ms. |
| `GET /v1/admin/analytics/search-queries` | 3 | 1,358 | 32–44 | The search summary table is small. |
| Categories, tags, navigation, settings, sitemap index, one game's report | 0–12 | 0–1,270 | under 1–28 | Small tables, or answered from Redis (0 statements). |

No endpoint sends more statements on the large catalogue than on the demo catalogue (no query per row).

### 4.2 What was changed

1. **Related games** (`games.public-repository.ts`, `findRelated`) scored **every public game** against the
   source game (a correlated count of shared tags per game): 53,000 buffers and a third of a second per game
   page on 5,000 games, growing with the catalogue. It now starts from the source game and reads only the
   games that share its primary category or one of its visible tags (`UNION ALL` of the two, counted per
   game), then applies the public rule and the same order (shared count, popularity, sort order, publish
   date, id). The answer is the same; the work grows with the size of the source's category and tags, not
   the catalogue.
2. **Index `games (status, plays_count DESC)`** — the homepage's "Most played" section reads the top games
   from the index instead of sorting all published games.
3. **Index `games (status, likes_count DESC, dislikes_count)`** — the `rated` order (`sort=rated`) reads the
   top games from the index.
4. **Index `game_builds (created_at DESC, id DESC)`** — the dashboard's newest builds read the newest rows
   instead of sorting every build.
5. **The large seed vacuums `games`.** Writing a catalogue rewrites each game row a few times (links, builds,
   badges), which left the table five times its size until autovacuum ran; plans were read on the compacted
   table, as on a live site.

The choices are recorded in [BE-0042](./decisions/BE-0042-query-tuning-on-the-large-catalogue.md).

### 4.3 Not changed, and the first scaling point

- **Counting the public games of a list.** Each list answers with its total (`meta.total`), so it counts
  every public game that matches: about 1,700 buffers and 9 ms at 5,000 games, a sequential scan of
  `games`. A partial covering index for the count was tried (in a transaction rolled back): the planner
  still preferred the scan, as reading the index costs as much. The first page of each list order is cached
  in Redis (`games:list`, [caching.md](./caching.md)), so the count runs once per cache period, not per
  visitor. **This is the first thing to change when the catalogue grows past about 50,000 games:** keep the
  count per filter in Redis, or answer `meta.total` as an estimate.
- **The admin game table** reads all games and sorts them (2,200 buffers, 22–51 ms). An index would not be
  faster at this size; revisit with the count above.
- **Year-long reports** read a year of summary rows (about 13,000 buffers, up to 0.7 s on this machine).
  Admin only; a possible saving is to leave out the join to `games` when no game-type filter is set.

## 5. Slow-query log

PostgreSQL logs every statement slower than `POSTGRES_SLOW_QUERY_MS` milliseconds (default **250**) with its
duration and text, in both `docker-compose.yml` and `docker-compose.prod.yml`
(`log_min_duration_statement`). Bind parameter values are never logged (`log_parameter_max_length=0`, and
`…_on_error=0`), so email addresses and other values the API passes as parameters stay out of the log
(checked 2026-12-17 on a throwaway `postgres:18-alpine` container: a 300 ms statement with a bound email
address was logged as `duration: 300.4 ms execute <unnamed>: SELECT pg_sleep(0.3), $1::text`, no
parameters). The API sends every value as a parameter (Prisma), so its statements log no data.

The threshold sits well above the slowest hot public read (section 4.1) and below the slowest admin report,
so a year-long report shows in the log and a public read only does when something is wrong. Read the log
with `docker compose logs postgres | grep duration:` (locally the setting takes effect when the container is
next created; [../runbooks.md](../runbooks.md) has the production steps).
