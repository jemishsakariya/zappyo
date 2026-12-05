# Frontend Security

Security rules for the public website and the frontend packages. The project-wide threat model and server
protections are in [../security.md](../security.md); this file covers what the frontend itself must do.

> **Status:** target design. The rules apply from the first line of code. The security review is in Phase 8.

## 1. What we protect against

| Threat | Where it could come from |
|---|---|
| A malicious or buggy **game** trying to read visitor data, steal a session, redirect the visitor, or attack other games | Uploaded and external games |
| **Script injection (XSS)** through content | CMS pages, blog posts, game descriptions, developer submissions, search text |
| **Forged requests (CSRF)** | Other websites making the visitor's browser call our API |
| **Leaked secrets** | Server values ending up in the browser bundle |
| **Malicious third-party scripts** | Ad and analytics providers, or anything injected through settings |
| **Clickjacking** | Another site framing ours |
| **Data left on shared devices** | `localStorage` contents |

## 2. Games are untrusted

This is the most important rule. Full design: [game-player.md](./game-player.md).

- A game is **never** served from the website's own origin. It runs on its own host under the game domain
  (`{gameKey}.play.zappyo.games`), one host per game ([decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md)).
- The iframe always has a `sandbox` attribute. `allow-top-navigation`, `allow-modals`, `allow-downloads`
  and `allow-popups-to-escape-sandbox` are never given.
- `allow-same-origin` is given only because the game's origin is never the website's origin, so the game
  cannot reach into the page or remove its own sandbox. If the game domain is not configured, the player
  refuses to load anything. It never falls back to a URL on the website's own host.
- Game hosts are the same *site* as the website, so `SameSite` does not stop a game from sending requests to
  our hosts with the visitor's cookie attached. The API refuses them with the exact `Origin` check and the
  CSRF token. The website never sets `document.domain`, never sets a cookie with a `Domain` attribute, and
  sends `Origin-Agent-Cluster: ?1`.
- The `allow` attribute lists only the features that game is permitted.
- The website builds the game URL only from the game key, build id and entry point returned by the API.
  It never takes a game URL from the query string, from user input or from a message.
- External iframe games load only from URLs saved by an admin and checked by the backend.
- The website never puts visitor data in the game URL.

### `postMessage`

Every incoming message goes through one validator. It is dropped unless:

1. `event.origin` is exactly the expected game origin. No wildcard, no "ends with" check, no `startsWith`.
2. `event.source` is our iframe's window.
3. The message passes the Zod envelope schema and the schema for its type.
4. The session id matches the current play session.
5. The game has the capability for that message type.
6. The rate limit for that type is not exceeded.

Outgoing messages always name the exact target origin. **Never `postMessage(…, '*')`** from the host.

The host never sends: cookies, tokens, user ids, emails, API details. Data that comes from a game (a score,
saved progress, an error message) is treated as untrusted input: validated, size-limited, never rendered as
HTML, never used to build a URL.

## 3. Content Security Policy for the site

The website sends a strict CSP header on every HTML response. The final header is assembled in one place
(the Next.js middleware or the proxy) and tested.

| Directive | Policy |
|---|---|
| `default-src` | `'self'` |
| `script-src` | `'self'` plus a per-request nonce. No `'unsafe-inline'`, no `'unsafe-eval'`. Provider hosts (ads, consent, analytics) are added **only** when that provider is enabled, from the adapter's own fixed list. |
| `style-src` | `'self'` plus the nonce. |
| `img-src` | `'self'`, the assets host, `data:` for tiny inline images, and enabled ad provider hosts. |
| `font-src` | `'self'` (fonts are self-hosted). |
| `connect-src` | `'self'` (the API is same-origin under `/api`), plus enabled provider hosts. |
| `frame-src` | The game domain (`https://*.<GAME_DOMAIN>`), allowed external game hosts, and enabled ad provider hosts. Nothing else can be framed. |
| `frame-ancestors` | `'none'` — nobody may frame our site. |
| `base-uri` | `'self'` |
| `form-action` | `'self'` |
| `object-src` | `'none'` |
| `upgrade-insecure-requests` | On |

Other headers the site sends: `X-Content-Type-Options: nosniff`, `Referrer-Policy:
strict-origin-when-cross-origin`, a `Permissions-Policy` that turns off features the site itself does not
use, and HSTS (set at the proxy; see [../deployment.md](../deployment.md)).

Rules:

- The CSP starts in report-only mode in staging, then enforces. It must be enforcing before launch.
- Inline scripts we need (the theme script, JSON-LD) carry the nonce.
- Adding a host to the CSP is a reviewed change inside a provider adapter, never an admin text field.
- The list of allowed external game hosts comes from the API and is part of the `frame-src` builder.
- A nonce makes HTML responses per-request. Pages already render per request over a tagged data cache
  ([FE-0012](./decisions/FE-0012-dynamic-pages-over-a-tagged-data-cache.md)), so the nonce costs no
  caching. P1-FE-10 wires it and confirms Next.js puts it on its own inline scripts; the fallback is a
  hash-based CSP for the few fixed inline scripts.

## 4. Rich text and other content

- CMS pages, blog posts and game descriptions are **sanitised by the backend** before they are stored and
  again before they are sent. The website still treats them as untrusted.
- Rich text is rendered through **one** component (`RichText`), which sanitises once more with an
  allow-list (headings, paragraphs, lists, links, images, tables, basic formatting). No `<script>`,
  `<iframe>`, `<object>`, event attributes, inline styles or `javascript:` links survive.
- `dangerouslySetInnerHTML` is allowed in exactly three files: `rich-text.tsx` (after sanitising),
  `json-ld.tsx` (see below) and `theme-script.tsx` (the fixed theme script; a `<script>`'s text cannot be
  passed as React children without breaking it). ESLint forbids it everywhere else.
- Everything else is rendered as text by React, which escapes it.
- JSON-LD is built from objects with a serializer that escapes `<`, `>` and `&`, so a game title cannot
  break out of the script tag.
- Search text and other query parameters are validated with Zod and shown only as escaped text.
- Images in rich text may come only from our assets host.

## 5. Links

- Links to our own pages are built with `lib/routes.ts`.
- External links open with `rel="noopener noreferrer"`.
- Links that come from developers or visitors (developer website, links inside submitted text) also get
  `rel="nofollow ugc"` and must be `http` or `https`. Any other scheme is dropped.
- Redirect targets (after login, after email verification) accept only relative paths on our own site.
  A full URL in a `next` parameter is ignored.
- Share links contain only the public page URL.

## 6. Cookies, sessions and CSRF — the client side

- The player session cookie is `__Host-zappyo_session`: HTTP-only, Secure, SameSite=Lax, set by the API.
  **JavaScript cannot read it and must never try.**
- The website never stores a session id, token or password in `localStorage`, `sessionStorage` or a
  readable cookie.
- The browser calls the API at same-origin `/api/*`, so the cookie is sent automatically and no cross-origin
  setup exists to get wrong.
- Every state-changing request (`POST`, `PATCH`, `PUT`, `DELETE`) sends the `X-CSRF-Token` header. The API
  client adds it; nobody adds it by hand. The token is obtained from the API together with the session
  state and kept in memory only.
- On `401`, the API client clears the in-memory session state and the UI shows the logged-out state. On
  `403 CSRF_FAILED`, it fetches a fresh token once and retries once.
- Login and register forms: no autocomplete tricks, correct `autocomplete` attributes, error messages that
  do not reveal whether an email exists.
- Anonymous visitors have no session. Their favorites and recently played stay on the device.

## 7. Secrets and configuration

- Only variables starting with `NEXT_PUBLIC_` reach the browser. Allowed there: the site URL, the game
  domain, the assets base URL. **Never** a key, password, token or internal host name.
- Server-only values (the internal API URL, the revalidation secret) are read in `lib/config.ts` in a
  server-only module. Importing it from a client component fails the build.
- Ad publisher ids and unit ids are public by nature and come from the API. Provider API credentials for
  reporting never leave the backend.
- Source maps are not served publicly in production.
- Error pages show a friendly message and, at most, a request id. Never a stack trace.

## 8. Internal endpoints

- `/internal/revalidate` and `/internal/health` are for our own systems.
- `/internal/revalidate` requires a secret header, compares it in constant time, accepts only known tag
  names, and is blocked from the public internet at the proxy.
- No internal endpoint returns data about visitors.

## 9. Third-party scripts

- A third-party script is loaded only by a reviewed adapter (ad provider, consent tool, analytics).
- No script loads before consent allows it (see [ads-and-consent.md](./ads-and-consent.md)).
- No admin field can add a `<script>`, an inline handler or a new CSP host.
- Where a provider supports it, load with Subresource Integrity or from a fixed versioned URL.
- A failing third-party script must never break the page: every adapter has a timeout and an error boundary.

## 10. Data on the device

| Key | Holds | Rule |
|---|---|---|
| Favorites | A list of game ids | No personal data. Size-limited. |
| Recently played | A list of game ids with timestamps (latest 50) | Same |
| Theme, sidebar state | Simple values | — |
| SDK progress for anonymous visitors | Small JSON per game | Size-limited per game and in total. Treated as untrusted when read back. |

- Everything read from `localStorage` is validated with a Zod schema. Bad data is thrown away, not trusted.
- Storage keys have one prefix (`zappyo:`) and a version, so the format can change safely.
- Storage access is wrapped in try/catch: private browsing or a full disk must not crash the page.

## 11. Uploads from the public site

The only public upload is on `/submit-game` (Phase 6).

- Files go **straight to private quarantine storage** with signed multipart URLs issued by the API. They
  never pass through the website server.
- The client checks file type and size first for a fast, friendly error. The real checks happen on the
  server; the client check is only for convenience.
- The form has bot protection, rate limits (server side) and email verification.
- The website never shows or links an uploaded file back to the public.

## 12. Checklist for a frontend change

- [ ] No new place renders HTML from data.
- [ ] No URL, redirect target or iframe source comes from user input.
- [ ] No secret behind `NEXT_PUBLIC_`; no secret in client code.
- [ ] State-changing calls go through the API client (CSRF header added).
- [ ] New `postMessage` types have a schema, a capability and a rate limit.
- [ ] New third-party host added only inside an adapter and the CSP builder.
- [ ] Data from `localStorage` is validated.
- [ ] Tests cover the unsafe input case (a script tag in a title, a `javascript:` link, a message from the
      wrong origin).
