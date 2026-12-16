# BE-0026 — Phase 6 table details: shared inbox enums, created-at-only history, one upload owner

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P6-BE-01) |
| **Affects** | `packages/database/prisma/schema.prisma` and migration `20261216180000_add_developers_and_submissions`, `packages/validation/src/{submissions,developers,inbox,contact,game-reports}/`, [../database-design.md](../database-design.md) sections 4, 6 and 7, [../api-design.md](../api-design.md) (developers, submissions, contact, game-reports) |

## Context

[Decision 0028](../../decisions/0028-phase-6-submission-rules.md) settles the Phase 6 statuses, columns,
events tables and the append-only trigger. Writing the migration and the contracts left smaller choices
that 0028 does not name: how the contact and report enums are shared, which columns history rows carry,
how the one-owner rule of an upload session is written, how a few nullable columns are read, and how the
emails are named.

## Decision

- **Shared inbox enums.** Contact messages and game reports use the same three database enums:
  `inbox_status` (`NEW`, `IN_PROGRESS`, `RESOLVED`, `DISMISSED`), `inbox_priority` (`LOW`, `NORMAL`,
  `HIGH`, default `NORMAL`) and `inbox_event_kind` (`NOTE`, `STATUS`, `PRIORITY`, `RESOLUTION`). The
  contracts share them too (`packages/validation/src/inbox/`), with the event row, the `PATCH` body and the
  inbox counts. A list filter also takes `OPEN` (`NEW` or `IN_PROGRESS`), what the sidebar counts.
- **History rows have `created_at` only.** `submission_status_history`, `submission_reviews`,
  `contact_submission_events` and `game_report_events` never change (the `forbid_update()` trigger), so
  they have no `updated_at`. The trigger raises with SQLSTATE `P0001` (`raise_exception`), so the message
  "rows of … are never changed" reaches the logs; a foreign-key code would be reported by Prisma as a
  foreign-key error without it.
- **One owner per upload session** is a check constraint, `num_nonnulls(created_by_admin_id,
  submission_id) = 1` (`upload_sessions_one_owner_check`). Tests that made upload sessions without an admin
  now give one.
- **Column details.**
  - `game_submissions.preview_key` is nullable: it is made when the preview build is, and has the game-key
    format check. `third_party_sdk_details` empty means none declared (no separate yes/no column);
    conversion reads it for the ads switch.
  - `game_submissions.converted_game_id` stays beside `games.source_submission_id`. Both are unique and
    `SET NULL`: the submission screen links to the game and the game banner to the submission without a
    join through the other table.
  - `submission_files.sort_order` keeps the developer's screenshot order. `scan_status` is `PENDING`,
    `SCANNING`, `CLEAN`, `UNSAFE` (malware, an unsafe archive, an image that does not decode), `FAILED`
    (the scan itself broke; retried).
  - `game_submissions.duplicate_of_submission_id` cannot point at its own row (a check).
  - `games.external_check_failures` (integer, default 0, never negative) is added here for P6-BE-15.
- **Email names are kebab-case template names**, like the existing ones (`admin-invite`,
  `player-verify-email`): `submission-verify-email`, `submission-received`, `submission-changes-requested`,
  `submission-approved`, `submission-rejected`, `staff-new-submission`, `staff-submission-auto-rejected`,
  `staff-contact-received`, `staff-copyright-report`, `staff-external-game-failing`, `email-settings-test`.
  0028 section 6 lists the same emails in capitals. `submission_status_history.email_kind` stores this
  name.
- **The resend route** is `POST /v1/submissions/resend-verification` (0028 section 5); the older
  `/{submissionId}/resend-verification` in api-design.md is replaced.

## Why

- One set of inbox enums, components and contracts serves both inboxes; the admin's `StatusTimeline` and
  `NotesThread` read one event shape.
- An `updated_at` on a row that can never change would only mislead.
- A check constraint keeps the one-owner rule true for every writer, including tests and the worker.
- Kebab-case names keep one naming style in `EmailMessageSchema`, which already holds the older templates.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Separate enums for contact and reports | Each can grow its own values | Two copies of the same lists, two event shapes for one timeline |
| A trigger for the one-owner rule | Could give a friendlier message | More code than a one-line check, same effect |
| Capitalised template names as in 0028 | Matches the decision's text | Two naming styles in one enum |

## Consequences

- Easier: the inbox routes and screens share code; history is safe from accidental edits.
- Harder: a real correction of a history row needs a new row (or a delete and insert by hand).
- Remember: a new upload session writer must set exactly one owner.

## When to revisit

When contact messages and reports need different statuses, or when developers get accounts and upload
sessions gain a third owner.
