# 0015 — Use sanitize-html to clean rich text on the server

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; the owner asked us to choose the best standard option |
| **Affects** | `apps/api` (saving rich text), `apps/web` (showing it), [security.md](../security.md) |

## Context

Admins write rich text in the TipTap editor: game descriptions, pages, blog posts and FAQs. Before that HTML
is stored or shown, everything dangerous must be removed. The tech stack sheet allows "DOMPurify or
sanitize-html".

## Decision

Rich text is cleaned with **sanitize-html**, on the server, every time it is saved. One shared allow-list
(which tags, attributes and link types are permitted) is used everywhere.

## Why

- Our cleaning happens on the server, in Node.js. sanitize-html is built for exactly that and needs no
  browser environment.
- DOMPurify is built for the browser. On a server it needs a simulated browser (jsdom) loaded beside it,
  which is heavier and one more thing to keep patched.
- sanitize-html works from an explicit allow-list: anything not listed is removed. That matches our
  "fail closed" security rule.
- It is mature, widely used and actively maintained.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| sanitize-html (chosen) | Made for Node.js; allow-list by design; light | A different library from the one many browser projects use |
| DOMPurify with jsdom | Very well known; excellent in browsers | Needs a simulated browser on the server; heavier |
| Storing the editor's JSON and rendering it ourselves | No HTML to clean | Much more code; every new format needs a renderer |

## Consequences

- The allow-list lives in one place and is covered by the hostile-input test set in the Phase 4 plan.
- HTML is cleaned when it is saved, so what is in the database is already safe. The website still treats it
  as untrusted and only renders it through one reviewed component.
- No script, style, iframe or event-handler attribute can ever be saved through a rich-text field. Ads and
  embeds therefore cannot be added through content — they go through their own reviewed modules.
- If we ever need to clean HTML in the browser as well, DOMPurify can be added there without changing this
  decision. The admin viewer does so ([AD-0010](../adminpanel/decisions/AD-0010-tiptap-editor-and-dompurify-viewer-on-shared-rules.md)),
  and the allow-list now lives in `@zappyo/validation` (`rich-text-rules.ts`) so both use the same rules.

## When to revisit

If sanitize-html stops being maintained, or a format we need cannot be expressed in its allow-list.
