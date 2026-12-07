# AD-0010 — TipTap editor and DOMPurify viewer, on rules shared with the server

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-07 |
| **Decided by** | Team (P2-AD-04) |
| **Affects** | `apps/admin/components/rich-text`, `packages/validation/src/rich-text`, `apps/api/src/common/html/sanitize.ts`, [decision 0015](../../decisions/0015-sanitize-html-for-rich-text.md), [../security.md](../security.md), [../../tech-stack.md](../../tech-stack.md) |

## Context

Admins write rich text (category and game descriptions now; pages and posts later) in the panel, and the
panel shows it back. [Decision 0015](../../decisions/0015-sanitize-html-for-rich-text.md) cleans it with
sanitize-html on the server every time it is saved, and says DOMPurify can be added in the browser if we
ever clean there too. The admin security rules ([../security.md](../security.md) section 7) ask for exactly
that: rich text is sanitised on the server **and** in the viewer before it is shown.

Three places therefore apply the same rules: the server's sanitiser, the panel's viewer, and the editor
(which should not let an admin write what the server will drop). If each held its own list of tags and link
rules, they would drift apart.

The admin CSP gives every `<style>` a nonce. TipTap adds its own `<style>` tag at start-up unless told not
to, and the browser refuses it.

## Decision

- **One set of rules** lives in `@zappyo/validation` (`src/rich-text/rich-text-rules.ts`): the allowed tags
  and attributes, the tags removed with their content, which link addresses are allowed
  (`parseRichTextLink`: `http`, `https`, `mailto` or a path on our site), which image addresses are allowed
  (`isRichTextImageSource`: files under `{media base}/media/`) and which numbers are allowed. The server's
  sanitiser, the viewer and the editor all import them.
- **The editor is TipTap 3** (StarterKit with headings 2–4, our own link and image extensions, and tables
  where the content type allows them). Pasted HTML is read only through those nodes and marks, so anything
  else never enters the document. It runs with `injectCSS: false`; the few ProseMirror rules it needs are in
  `styles/globals.css`. It is loaded with `next/dynamic` (`ssr: false`) only by forms that show it.
- **The viewer cleans with DOMPurify 3** in the browser, with the shared rules plus a per-tag hook. Without
  a DOM, DOMPurify hands its input back unchanged, so our `sanitizeRichText` throws instead, and the viewer
  renders nothing on the server: rich text appears once the browser has cleaned it.
- The media base URL the image rule needs comes from the server's environment through a small
  `PanelConfigProvider` in the panel layout. The panel reads no secret for it.

## Why

- A single rule set cannot drift: a link the editor accepts is a link the server keeps and the viewer shows.
- DOMPurify is the standard browser sanitiser, works on the real DOM, and is what decision 0015 named for the
  browser. sanitize-html would need a bundle of Node polyfills in the browser.
- TipTap is the editor of the tech stack sheet; its schema-based paste handling is a first filter, not the
  only one.
- Turning off TipTap's style tag keeps the CSP strict (no `'unsafe-inline'` for styles).

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Shared rules, DOMPurify in the viewer (chosen) | One rule set; standard browser cleaner | A second sanitiser library, in the admin bundle only |
| sanitize-html in the browser too | Same library on both sides | Large bundle with Node polyfills; not built for the browser |
| No cleaning in the viewer (trust the stored HTML) | Least code | Breaks security.md section 7; a bad row or a server bug could run code in the panel |
| Separate lists per app | No shared package change | The lists drift; the editor accepts what the server drops |

## Consequences

- Changing what rich text may contain is one edit in `rich-text-rules.ts`, with its tests, and it applies
  to the server, the viewer and the editor at once.
- The viewer shows nothing until the browser has run; the screens that show rich text are client-rendered
  anyway ([AD-0002](./AD-0002-client-rendered-screens-behind-a-server-guard.md)).
- `dangerouslySetInnerHTML` is allowed in `rich-text-viewer.tsx` and nowhere else in the panel's feature
  code (the ESLint rule in `packages/config/eslint/react.js`).
- The website's `RichText` component (Phase 3) can use the same rules.

## When to revisit

If DOMPurify or TipTap stops being maintained, or the CSP rules change so that TipTap's injected styles
become acceptable (they should not).
