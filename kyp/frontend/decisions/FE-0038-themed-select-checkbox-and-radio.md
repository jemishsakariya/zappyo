# FE-0038 — Dropdowns, checkboxes and radio buttons are the browser's own controls, drawn in our look

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-27 |
| **Decided by** | Owner (the look), development team (the way) |
| **Affects** | `packages/ui` (`Select`, `Checkbox`, `Radio`, the utilities `select-field`, `choice-control`, `choice-check`, `choice-dot` in `tokens/theme.css`, `lib/open-select.ts`); every form of the admin panel and the website |

## Context

The closed `Select` had our look, but its open list was the browser's own grey list. Checkboxes and radio
buttons were the browser's own too. The owner asked for all of them to match the theme in the whole panel.

## Decision

1. **`Select` stays a real `<select>`.** Its list is styled with CSS customizable select
   (`appearance: base-select`): `--surf`, `--line` border, radius 16, options 36px high (44px for touch), the
   chosen one bold with a tick. Chrome, Edge and Chrome on Android support it from version 135, Safari from 27.
2. **Firefox keeps its own list** until it supports `base-select` (December 2026: only behind a flag). The
   closed field looks the same there, the options have our colours, and everything works.
3. **`Checkbox` and `Radio` are real inputs** with `appearance: none`: 18px, `--surf2` with a `--mute`
   border, `--accFill` when chosen. `Checkbox` has `indeterminate` for "some of them". In high-contrast mode
   the browser draws its own control again.
4. **An open list behaves like the browser's own** (`guardOpenSelectLists`). A Radix dialog listens on the
   document: without this, Esc closed the dialog together with the list, and the dialog's scroll lock held
   the list still. And the browser took the space in a typed name ("Car racing") as "choose", so it stopped
   at the first name that fitted so far ("Car games"); now the whole name is matched.
5. **No raw control in a feature.** Use `Select`, `Checkbox` and `Radio` from `@zappyo/ui`. An input that is
   visually hidden behind its own drawn label (the preview's device buttons) may stay raw.

## Consequences

- No new package. Labels, forms, typing a name to choose, phones and screen readers work as before.
- Where our list is drawn, Space opens it (in Chrome an arrow key does too; Safari's engine ignores arrows on
  a closed select), the arrows move and Enter chooses. In Firefox an arrow still changes the value at once,
  so the rule "a select only chooses" (admin `ui-ux.md` section 13) stays.
- Date and time fields keep the browser's own calendar. That is a separate piece of work.

## Alternatives considered

- **Radix Select:** the same look in every browser, but more JavaScript on each page with a form, no option
  with an empty value (our "all" filters), and another behaviour in every form and test.
- **Our own listbox:** we would have to rebuild and keep correct the keyboard, touch and screen-reader
  behaviour that the browser already has.
