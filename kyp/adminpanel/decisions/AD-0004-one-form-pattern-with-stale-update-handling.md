# AD-0004 — One shared form pattern, with stale-update handling

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `apps/admin/components/form`, `apps/admin/components/feedback`, every create and edit screen |

## Context

The admin panel has many forms, from a two-field tag dialog to the eight-tab game editor. Several admins may
work at the same time. Without a rule, each form would handle validation, saving, errors and conflicts in
its own way, and two admins editing the same game could silently overwrite each other.

The sheet already fixes the tools: React Hook Form and Zod schemas shared with the API
([decision 0006](../../decisions/0006-zod-schemas-are-the-single-contract.md)). The API rules already say
edits send the `updatedAt` they loaded and get `409 STALE_UPDATE` on conflict
([api-design.md](../../api-design.md)). This record fixes how the UI uses them.

## Decision

Every create and edit form in the admin panel uses the same building blocks and behaves the same way:

1. **Validation** comes from the shared Zod schema through the React Hook Form resolver. No second rule set.
2. **One form component per resource**, used for both create and edit.
3. **Shared field components** render label, hint, error and accessibility wiring.
4. **The same save feedback everywhere:** disabled when clean, "Saving…", toast on success, field errors
   from the server placed on fields, error banner with request id for anything else.
5. **Unsaved-changes guard** on navigation, tab close and tab switch.
6. **Stale updates are never overwritten silently.** On `409 STALE_UPDATE` a dialog explains that someone
   else saved first. The admin chooses to reload the latest version, or to copy their own changes first and
   then reload. There is no "overwrite anyway" button.
7. **Large forms save per section.** Each game editor tab is its own form with its own save.

The full rules are in [../conventions.md](../conventions.md).

## Why

1. **Consistency.** An admin who has used one form knows all of them.
2. **Safety.** Losing a colleague's work silently is one of the worst admin-panel failures. Refusing the
   save and explaining is safer than any automatic merge.
3. **Less code and fewer bugs.** Behaviour is written once in the building blocks.
4. **Per-tab saving** keeps conflicts small: two admins can edit different tabs of the same game.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Shared pattern + refuse on conflict | Simple, predictable, safe | The second admin must re-apply their change by hand |
| Last write wins | Nothing to build | Silent data loss |
| Automatic field-level merge | Fewer interruptions | Complex; surprising results; hard to test |
| Locking ("Anna is editing this") | Prevents conflicts early | Needs presence tracking; stale locks when a tab is left open |

## Consequences

- Every edit response must include `updatedAt`, and every edit request must send it.
- After a successful save the form must take the new `updatedAt` from the response, or the next save would
  conflict with itself.
- The "copy my changes" option needs a readable summary of the changed fields.
- If conflicts turn out to be common on some screen, a soft "someone else is editing" notice can be added
  later without changing this rule.

## When to revisit

When the team of admins grows enough that conflict dialogs are frequent, consider presence indicators or
finer-grained saving.
