# FE-0036 — Cookiebot is wired in as one more consent adapter

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-19 |
| **Decided by** | The team, while building P8-BE-18, P8-FE-13 and P8-AD-17, after the owner chose Cookiebot ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 7) |
| **Affects** | `packages/validation/src/ads/ads-settings.ts`, `packages/ad-providers/src/csp-sources.ts`, `apps/web/features/consent/` (`lib/cookiebot.ts`, `components/cookiebot-script.tsx`, `components/consent-provider.tsx`), `apps/web/app/layout.tsx`, `apps/admin/features/ads/` (consent form and screen); [../ads-and-consent.md](../ads-and-consent.md) section 6, [../security.md](../security.md) section 3 |

## Context

The website has asked for consent through one small adapter interface since Phase 5 (`ConsentToolAdapter`,
P5-FE-06): the `STUB` banner for tests, and `NONE` until the owner chose a Google-certified tool. On
2026-12-19 the owner chose **Cookiebot**. Zappyo launches without ads, but Google Analytics and Sentry's
browser SDK still wait for analytics consent (FE-0031, FE-0032), so the tool must run with ads off. The
policy is enforced and names hosts, with a nonce and no `'strict-dynamic'` (FE-0034).

The consent settings live in their own `consent` group next to the `ads` group. The public ad configuration
carries them unchanged when every ad is switched off (`buildPublicAdsConfig`), and the public settings name
the tool in `adSources.consentTool` whatever the ad switch says, so the chosen tool already reached the
website with ads off; nothing had to change for that (checked by `ads-settings.integration.test.ts`).

## Decision

1. **`COOKIEBOT` is a consent tool** (`CONSENT_TOOLS = ['NONE', 'COOKIEBOT', 'STUB']`). Its `toolId` is
   Cookiebot's **Domain Group ID**, the `data-cbid` of its script: required with Cookiebot and checked as a
   UUID (any version), on the stored group and on the save body. The admin's consent screen offers it with a
   "Cookiebot Domain Group ID" field.
2. **The script.** Only while Cookiebot is the chosen tool and its id is a UUID, the root layout renders,
   right after the Consent Mode defaults:
   `<script id="Cookiebot" src="https://consent.cookiebot.com/uc.js" data-cbid="…" data-blockingmode="none" data-consentmode="disabled" nonce="…" async>`.
   - `async`: Cookiebot never holds up the page. Until it answers the visitor's consent is `pending`, so
     nothing that needs consent runs and Consent Mode stays at its `denied` defaults.
   - `data-blockingmode="none"` (Cookiebot's documented value for "no automatic blocking"; leaving it out
     means the same): Zappyo's own code already loads each third party only after consent allows it, and
     Cookiebot says its automatic blocking is not fully compatible with a CSP.
   - `data-consentmode="disabled"`: Zappyo's `ConsentProvider` stays the **one** part that sends
     `gtag('consent', 'update', …)`, after the admin's rules (`withoutConsent`). Cookiebot sets no defaults
     of its own either way; the inline snippet sets them before any script.
   - The nonce: Cookiebot reads the nonce of its own tag and puts it on every script and `<style>` it adds
     (seen in `uc.js`, `applyNonce`), so the policy needs no `'unsafe-inline'` for styles, unlike the
     `style-src 'unsafe-inline'` its CSP guide lists.
3. **The adapter** (`createCookiebotConsentAdapter`) reads `window.Cookiebot` after each of Cookiebot's
   window events `CookiebotOnConsentReady`, `CookiebotOnLoad`, `CookiebotOnAccept` and `CookiebotOnDecline`,
   and once when the page subscribes (Cookiebot may answer before React runs). No object yet, or
   `hasResponse` false, is `pending`; an object without Cookiebot's shape is a failed tool (nothing allowed).
   The mapping is Cookiebot's own Consent Mode mapping: `statistics` → `analytics_storage`; `marketing` →
   `ad_storage`, `ad_user_data` and `ad_personalization`; `preferences` has no Zappyo part. "Cookie
   settings" calls `Cookiebot.renew()`. A withdrawal fires `CookiebotOnDecline` (or `OnAccept` with fewer
   categories); the provider re-reads it and Google Analytics and Sentry stop as they do with the stub.
4. **The policy** names Cookiebot's hosts only while it is the chosen tool, through
   `CONSENT_TOOL_CSP_SOURCES.COOKIEBOT` (the same path as the ad providers, P5-FE-13): `script-src`
   `https://consent.cookiebot.com` and `https://consentcdn.cookiebot.com` (`uc.js` loads the banner from the
   first and its configuration from the second; the hosts are named because our policy has no
   `'strict-dynamic'`), `connect-src` the same two, `frame-src` `https://consentcdn.cookiebot.com`,
   `img-src` `https://imgsct.cookiebot.com` and `https://consentcdn.cookiebot.com` (the widget icon). Only
   the `.com` hosts: Cookiebot's EU CDN (`.eu`) would need its own setting.
5. **Tests never reach Cookiebot.** `tests/site-wide/cookiebot.spec.ts` answers `uc.js` with a small fake
   that keeps `window.Cookiebot`, fires the same events and draws a two-button banner built with DOM calls
   (no inline style); every other Cookiebot request is stopped and recorded, and the Google tag is faked.

Sources (read 2026-12-19): Cookiebot's developer page (the `Cookiebot` object, `renew()`, the events and the
script attributes) <https://www.cookiebot.com/en/developer/>; Cookiebot and CSP
<https://support.cookiebot.com/hc/en-us/articles/360018907220>; the current `uc.js`
(`https://consent.cookiebot.com/uc.js`), read for the hosts it loads from, the events it fires, its nonce
handling and its own Consent Mode mapping.

## Why

- One more adapter keeps every ad and analytics part unchanged: they read `useConsent()` as before.
- One writer of Consent Mode keeps the admin's `withoutConsent` rule in one place; two writers could disagree
  (a refusal under `NON_PERSONALISED` still allows non-personalised ads here).
- Manual blocking and a nonce keep the enforced policy strict, without `'strict-dynamic'` or
  `'unsafe-inline'`.

## Alternatives considered

- **Letting Cookiebot send Consent Mode updates** (its default). It would also set Google's developer id
  for certified CMPs. Rejected for now: two writers, and no Google tag but Analytics runs at launch.
  Reconsider with real AdSense (P5-FE-07), together with Cookiebot's IAB TCF framework (`data-framework`).
- **Automatic blocking** (`data-blockingmode="auto"`). It rewrites script tags and is not fully compatible
  with a CSP, says Cookiebot. Rejected.
- **`'strict-dynamic'` with no host list**, as Cookiebot's guide shows. It changes the whole policy (FE-0034).
  Rejected; the hosts are named instead.
- **Loading Cookiebot from a client component after hydration.** It would start later and would need the
  nonce in client code. Rejected: the server renders the tag with the request's nonce.

## Consequences

- The real Cookiebot has not run against this site (tests never reach it): its banner, styles and frame
  under the enforced policy are checked on staging, from the policy reports (P8-FE-07).
- In Cookiebot's account the owner keeps Google Analytics and error tracking in the **Statistics** category,
  and leaves automatic blocking off (the steps are in [../../owner-launch-steps.md](../../owner-launch-steps.md)).
- Before real ads: decide whether Cookiebot's Consent Mode and TCF are switched on (alternative 1).
