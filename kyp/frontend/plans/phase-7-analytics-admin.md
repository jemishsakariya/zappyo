# Phase 7 — Analytics and Administration · Frontend

| | |
|---|---|
| **Status** | Not started |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 2, 3 and 5 done (player events, pages, consent state). Backend Phase 7: analytics ingestion endpoint, popularity and trending calculations. |
| **Last updated** | 2026-12-06 |

## Goal

At the end of this plan the public website reports what visitors do — page views, play clicks, launch
attempts, successful and failed loads, load time, sessions, favorites, votes, searches — to our own
analytics endpoint, in a privacy-conscious way. Trending, popular and most-played lists and the badges show
real, calculated data. Google Analytics can be turned on by admins and loads only with consent.

Most of this phase is backend and admin panel work. The frontend part is small but touches many pages.

## Read first

- [../../backend/analytics.md](../../backend/analytics.md) — event names and payloads are defined there
- [../game-player.md](../game-player.md) (section 12, player events)
- [../ads-and-consent.md](../ads-and-consent.md) (section 6, consent)
- [../performance.md](../performance.md) (section 9, how we measure)
- [../security.md](../security.md)

## In scope / Out of scope

- **In:** the analytics event client, page view tracking, player event wiring, feature events, web vitals
  reporting, ad outcome events, the optional Google Analytics adapter, switching lists and badges to real
  calculated data.
- **Out:** storing, aggregating and bot-filtering events (backend); dashboards and reports (admin panel);
  revenue reporting (backend, after provider approval).

## Steps

### Event client

- [ ] **P7-FE-01 — Analytics event client**
  - **Do:** Build one small client: a typed `track(eventName, payload)` whose names and payloads come from
    the shared Zod schemas; a queue that sends batches to the ingestion endpoint, and flushes with
    `sendBeacon` when the page is hidden; a random per-tab session id kept in memory; no cookies and no
    personal data. It never throws and never blocks the UI. It sends nothing for automated browsers and
    prerendering, and respects the analytics setting and the consent rules defined by the backend doc.
  - **Where:** `apps/web/features/analytics/`.
  - **Depends on:** backend ingestion endpoint and event schemas.
  - **Done when:** any feature can record an event with one typed call, and a failed send is silent.
  - **Tests:** unit — batching by size and time; flush on page hide; invalid payload is dropped and logged
    in development; network failure does not throw and does not retry forever; nothing sent for an
    automated browser; nothing sent when analytics is off.

- [ ] **P7-FE-02 — Page views**
  - **Do:** Send `page_view` on first load and on every client navigation, with the page type (home, game,
    category, …), the content id where there is one, the device class and the referrer's host only.
  - **Where:** `apps/web/features/analytics/`, root layout.
  - **Depends on:** P7-FE-01.
  - **Done when:** one view is counted per page shown, including back and forward navigation.
  - **Tests:** Playwright — one event per navigation; correct page type and id on a game page; no full
    referrer URL and no query string values in the payload.

### Game events

- [ ] **P7-FE-03 — Player events**
  - **Do:** Wire the player's events to analytics, keeping them clearly separate: play button click,
    launch attempt (iframe created), successful load with duration, failed load with a reason code,
    timeout, unsupported (as its own event, not a failure), session end with duration measured by the
    host. For SDK games with the lifecycle capability, also record started, paused, resumed and game over.
  - **Where:** `apps/web/features/player/`.
  - **Depends on:** P7-FE-01; Phase 2 player events.
  - **Done when:** an admin can tell apart "clicked Play", "tried to load", "loaded" and "actually played".
  - **Tests:** unit — mapping from each player event to the event name and payload. Playwright — play a
    fixture: click, attempt and success events in order with a duration; the never-ready fixture sends a
    timeout event; the desktop-only fixture on a phone sends unsupported and no failure; leaving the page
    sends session end; the SDK fixture sends lifecycle events only when the capability is on.
  - **Plan change (P2-FE-10):** the player ends a session on Restart, on an error and when it leaves the
    page in the app (`onSessionEnd`), but not when the tab is hidden: it pauses the game instead
    ([FE-0017](../decisions/FE-0017-player-controller-hook-and-stage.md)). A tab that is closed while a game
    plays sends no `onSessionEnd`. Send that session's length here, with `sendBeacon` on `pagehide`, from the
    time of the last `ready`; add a test that closing the page while playing sends one session end.

- [ ] **P7-FE-04 — Feature events**
  - **Do:** Record: search (query length and result count, plus the query text only if the backend doc
    allows it), favorite added and removed, vote, category and tag opened, share, report sent, related
    game clicked, ad slot outcomes from the `AdSlot` callback, and in-game ad outcomes.
  - **Where:** the features that own each action.
  - **Depends on:** P7-FE-01.
  - **Done when:** every event listed in the backend analytics doc that starts in the browser is sent from
    exactly one place.
  - **Tests:** unit — one test per event for name and payload. Playwright — favorite, vote and search each
    produce one event.

- [ ] **P7-FE-05 — Web vitals reporting**
  - **Do:** Measure LCP, INP and CLS with the `web-vitals` library on real visits and send them through
    the event client with the page type and device class.
  - **Where:** `apps/web/features/analytics/`.
  - **Depends on:** P7-FE-01.
  - **Done when:** the admin panel can show the 75th percentile per page type from real visits.
  - **Tests:** unit — metric mapping. Playwright — a vitals event is sent when the page is hidden.

### Third-party analytics

- [ ] **P7-FE-06 — Optional Google Analytics**
  - **Do:** Add a Google Analytics adapter behind the same consent gate as ads: off unless an admin has
    set the id, loaded only when `analyticsAllowed` is true, with Consent Mode signals, and its hosts added
    to the CSP only when enabled. Page views are forwarded on navigation.
  - **Where:** `apps/web/features/analytics/providers/`, CSP builder.
  - **Depends on:** P7-FE-01; Phase 5 consent state; backend analytics settings.
  - **Done when:** turning it on in the admin panel is enough, and without consent no request is made.
  - **Tests:** unit — no load without an id; no load without consent; CSP hosts only when enabled.
    Playwright (host mocked) — consent refused: zero requests; consent given: the script loads and a page
    view is sent on navigation.

### Real data on the site

- [ ] **P7-FE-07 — Lists and badges from real calculations**
  - **Do:** Point "Trending now", "Most played", "Popular right now", `/popular-games` and
    `/trending-games` at the calculated lists. Show the play count and rating exactly as the API returns
    them (hidden when absent). Take the NEW / HOT / TOP badge from the API. Remove any interim ordering
    left from Phase 3.
  - **Where:** `apps/web/features/home/`, `features/catalog/`, `features/game/`, services.
  - **Depends on:** backend popularity and trending resources.
  - **Done when:** no list order, count, rating or badge on the site is decided in frontend code.
  - **Tests:** component — count and rating hidden when the API gives none; the badge follows the API
    field. Playwright — with seeded statistics, the most-played order matches the seeded play counts; a
    code search check in CI confirms no badge or popularity rule lives in `apps/web`.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Event client queue and safety, event mappings, consent and settings gates, CSP for Google Analytics | Vitest |
| Component | Count, rating and badge rendering from API fields | Vitest + Testing Library |
| End-to-end | Page views, player events in order, failure and unsupported events, feature events, vitals, Google Analytics gate, real list order | Playwright |
| Manual checks | Watch the network tab for a full visit and confirm no personal data leaves; compare event counts with the admin dashboard | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] No event contains personal data, a full referrer URL, a cookie value or a login id.
- [ ] kyp docs updated (see below).

## Docs to update when this plan is finished

- [../game-player.md](../game-player.md) — the final event mapping in section 12.
- [../performance.md](../performance.md) — real-user monitoring as built.
- [../ads-and-consent.md](../ads-and-consent.md) — analytics consent as built.
- [../security.md](../security.md) — CSP entry for Google Analytics.
- [../prototype-reference.md](../prototype-reference.md) — note that lists and badges now use real data.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P7-FE-06 (live check only) | A Google Analytics id from the owner, if they want it. Optional. | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-06 | Note added to P7-FE-03 by P2-FE-10: a hidden tab pauses the game and ends no session, so this step sends the session of a closed tab. |
