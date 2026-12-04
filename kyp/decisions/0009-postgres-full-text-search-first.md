# 0009 — Use PostgreSQL full-text search first

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (spec and tech stack sheet) |
| **Affects** | `apps/api` search and games modules; [backend/database-design.md](../backend/database-design.md) |

## Context

Visitors search for games by name, category and tag. A dedicated search engine (Elasticsearch, Meilisearch)
gives excellent search but is one more service to run, secure, back up and keep in sync.

## Decision

Game search uses **PostgreSQL's built-in full-text search** at launch. Search sits behind a small search
service in the API so the engine behind it can be replaced later.

## Why

- At launch the catalogue is small; PostgreSQL handles it easily.
- No extra service, no data to keep in sync, no extra memory on a single server.
- Both the spec and the sheet ask for this.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| PostgreSQL full-text search (chosen) | Already there; always consistent with the data | Typo tolerance and ranking are basic |
| Meilisearch | Great typo tolerance and speed | Another service and a sync job |
| Elasticsearch | Very powerful | Heavy for one server |

## Consequences

- Games get a search column and a suitable index; partial-word matching uses a trigram index.
- Search queries are logged (without personal data) so we can see what people look for and what returns
  nothing.
- Callers use the search service function, never raw search SQL, so replacing the engine touches one place.

## When to revisit

Once the catalogue reaches thousands of games, or when search quality complaints show that typo tolerance
and smarter ranking are needed.
