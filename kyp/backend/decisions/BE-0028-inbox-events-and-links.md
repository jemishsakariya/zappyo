# BE-0028 — The inbox events, the note as a status reason, the admin links and the inbox counts

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P6-BE-12, P6-BE-13, P6-BE-14) |
| **Affects** | `apps/api/src/common/inbox/`, `apps/api/src/modules/contact/`, `apps/api/src/modules/game-reports/`, `apps/api/src/modules/developers/`, `apps/api/src/modules/inbox/`, `packages/validation/src/inbox/`, [../api-design.md](../api-design.md) (developers, submissions, contact, game-reports), [../security.md](../security.md) section 8 |

## Context

[Decision 0028](../../decisions/0028-phase-6-submission-rules.md) sections 2 and 9 give contact messages and
game reports an append-only events table each (`NOTE`, `STATUS`, `PRIORITY`, `RESOLUTION`), say that hiding a
game from a report gives the report "a `STATUS` event with the same reason", and ask for
`GET /v1/admin/inbox-counts`. Building the two inboxes left five smaller choices: how one `PATCH` becomes
events, where a reason goes, whether inbox work is also audit-logged, which panel addresses the staff emails
link to, and where the counts route lives.

## Decision

- **One `PATCH`, its events in a fixed order.** `planInboxUpdate` (`common/inbox/inbox-update.ts`) turns the
  body into the row change and its events: `STATUS`, `PRIORITY`, `RESOLUTION`, then `NOTE`. A value sent
  unchanged adds nothing, and a request that changes nothing saves nothing (the row and its `updatedAt` stay).
  The events of one request are stored 1 ms apart (`inboxEventTime`), so ordering by `created_at` keeps the
  order they were made in.
- **A note sent with a status change is its reason.** It becomes the `STATUS` event's `message` instead of a
  separate `NOTE`. Hiding a game from a report is then the existing `POST /v1/admin/games/{gameId}/disable`
  with its reason, followed by a `PATCH` of the report with `status` and `note` set to the same reason.
- **Inbox work is not in the audit log.** Each contact message and report already keeps who changed what and
  when in its own append-only table; the audit log stays for account, content, money and settings changes.
  Developer edits are audited (`developers.updated`), with the names of the changed fields only.
- **Admin links.** Staff emails link to the panel's inbox with the item open:
  `{admin}/inbox/contact?open={id}` and `{admin}/inbox/game-reports?open={id}`. The panel (P6-AD-06, P6-AD-07) reads
  `open` to show the item's drawer.
- **Inbox counts are their own module.** `GET /v1/admin/inbox-counts` (`modules/inbox/`) is built with the
  inboxes rather than with P6-BE-08. The contact and reports modules hand it their open counts; the
  submissions count is a plain count of `PENDING_REVIEW`. A count the caller may not see is `null`.

## Why

- A fixed order and a 1 ms step make the history read the same way every time, without a sequence column.
- Keeping the reason on the `STATUS` event is what decision 0028 asks for, and reads better in the history
  ("Dismissed: works for me") than a status change followed by a separate note.
- Two records of the same inbox change would drift; the events table is already the history staff read.
- A query parameter keeps the inbox list behind the drawer, so closing it lands where staff work.
- The counts depend only on tables that exist now; waiting for P6-BE-08 would leave the badges without a
  route while the inboxes are already usable.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| A `reason` field beside `note` in the `PATCH` | Explicit | A second text field for the panel and the contract; most status changes have no reason |
| Also write inbox changes to the audit log | One place for every admin action | Two histories of the same change; personal text from visitors in the audit log |
| A sequence column on the events tables | Exact order | A schema change for something a time step already gives |
| Item pages (`/inbox/contact/{id}`) | One address per item | The panel's design opens items in a drawer over the list |

## Consequences

- Easier: both inboxes share one tested rule for history; staff emails open the item directly.
- Harder: a note meant as a separate remark must be sent without a status change.
- Remember: the panel's "hide game" action makes two calls (disable, then the report `PATCH`); if the second
  fails the game is still hidden and the panel should offer the `PATCH` again.

## When to revisit

When staff want to audit inbox work in the audit log, or the panel needs a reason on priority changes.
