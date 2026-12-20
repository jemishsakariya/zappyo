# 0038 — The owner's launch answers: what Zappyo launches with, and what it does without

| | |
|---|---|
| **Status** | Accepted (point 3's open certificate question was settled on 2026-12-19 by [0039](./0039-game-hosts-one-label-under-zappyo-games.md)) |
| **Date** | 2026-12-19 |
| **Phase** | 8 |
| **Related** | [0016](./0016-game-hosts-under-play-zappyo-games.md), [0029](./0029-cloudflare-turnstile-for-public-forms.md), [0031](./0031-phase-8-production-rules.md), [0033](./0033-backups-from-one-container.md), [0037](./0037-dependency-update-pull-requests.md), [deployment.md](../deployment.md), [owner-launch-steps.md](../owner-launch-steps.md) |

## Context

On 2026-12-18 the team listed what only the owner could decide or provide (the Phase 8 questions and
[README.md](../README.md) section 7). The owner answered on 2026-12-19. This record writes the answers down
in one place, with what each one changes, so the plans and docs can point here.

## Decision

1. **Hosting and budget:** the owner chooses the server and the paid services later, preferring free or
   cheap ones. Everything stays written for a plain Ubuntu server ([0031](./0031-phase-8-production-rules.md)).
2. **Domain:** most probably `zappyo.games`, as planned.
3. **Cloudflare on the free plan.** What the free plan gives is enough for the website, admin, assets and
   upload hosts, the cache purge token, Turnstile and one rate-limiting rule
   ([infrastructure/cloudflare/README.md](../../infrastructure/cloudflare/README.md)). Its Universal certificate
   covers `zappyo.games` and `*.zappyo.games` only: the game hosts `{key}.play.zappyo.games` and the staging
   hosts (`*.staging.zappyo.games`, `*.play.staging.zappyo.games`) are one level deeper and need Advanced
   Certificate Manager, which is paid. **Open, for the owner:** pay for it, or move the game hosts (and
   staging) to names the free certificate covers, which means a change to
   [0016](./0016-game-hosts-under-play-zappyo-games.md). Nothing is changed until the owner chooses.
   *Update 2026-12-19:* the owner chose the second way, without paying: every host is now one label under
   `zappyo.games` (games `{gameKey}.zappyo.games`, staging `staging.zappyo.games`, `staging-admin.…`),
   all covered by the free certificate ([decision 0039](./0039-game-hosts-one-label-under-zappyo-games.md)).
4. **No backups.** The owner does not want the off-server copy, the encryption key holders or the restore
   rehearsal. The backup image and scripts ([0033](./0033-backups-from-one-container.md)) stay in
   the repository, unused: the daily timer is not installed and `BACKUP_*` stays empty. **Risk accepted by the
   owner:** if the server or its disk is lost, every game, account, page and statistic is lost with it.
5. **No uptime service.** The owner watches the site by hand. The health endpoints, the worker's alerts and
   the admin system pages stay as built.
6. **The load test target** (P8-PL-10), measured on staging: 500 players active at the same time; 50,000
   visits a day; 1,000 API connections at the same time with realistic requests. The script is
   `tests/load/launch-target.js`; how the numbers become rates is in
   [backend/performance.md](../backend/performance.md) section 6.
7. **Consent tool: Cookiebot.** It replaces the stub wherever consent is asked (analytics, Sentry in the
   browser, ads when they start); its Domain Group ID is entered in the admin panel.
8. **Security finding F4: the audit log is enough.** No email when an admin account is locked or signs in
   from a new device ([security.md](../security.md) section 9.6).
9. **Email: Gmail through Nodemailer's SMTP** (`smtp.gmail.com`), as built. The owner puts the address and
   app password in the server's environment file.
10. **Turnstile** on the public forms, as built ([0029](./0029-cloudflare-turnstile-for-public-forms.md)); the owner
    makes the keys.
11. **Sentry in production only.** `SENTRY_DSN` is set in `production.env` and left empty in `staging.env`.
12. **The branch rule on `main`:** yes. The owner turns it on (this repository's automation cannot change
    rules); the steps and the check names are in [owner-launch-steps.md](../owner-launch-steps.md).
13. **Structured data:** the owner checks the pages in Google's Rich Results Test and the Schema.org
    validator by hand (both answer automated requests with a bot check), from sample pages the team gives.
14. **Phase 2 engine builds:** launch with the tested open-source samples. Construct and Unity's
    decompression fallback stay "not verified"; the owner sends builds later if needed.
15. **The second person's checks** (runbooks, real devices, screen reader) wait until after launch.
16. **Legal pages:** the team researches comparable game sites and writes complete pages. They stay marked
    for legal review: they are not legal advice.
17. **Launch without ads.** AdSense and H5 Games Ads are applied for later; the ad system stays built and
    switched off.
18. **Public Suffix List entry:** after the domain is registered, by the owner. *Update 2026-12-19:*
    withdrawn. With games one label under `zappyo.games` no entry is possible
    ([decision 0039](./0039-game-hosts-one-label-under-zappyo-games.md) point 6).
19. **Dependabot pull requests:** the team reviews all six; the owner merges them ([0037](./0037-dependency-update-pull-requests.md)).
20. **Leftover test data in the development database:** delete it.

## Alternatives considered

- **Keep a backup on the same server only.** Free, and it would undo a mistaken deletion, but it does not
  survive the loss of the server; the owner chose no backups at all.
- **Cloudflare Pro for the WAF managed rules.** Not needed for launch; the free plan's one rate-limiting rule
  covers the forms, and the API has its own limits.

## Consequences

- Phases 2 and 4 are no longer blocked on the owner's builds; Phase 4 still needs the owner's validator check
  (P4-FE-03). Phase 5's live ads and Phase 7's ad revenue wait for the ad networks after launch.
- The launch checklist ([deployment.md](../deployment.md) section 14) loses the backup, restore and uptime
  lines, and the owner's own steps are in [owner-launch-steps.md](../owner-launch-steps.md).
- Point 3 can block launch: without a certificate for the game hosts, no hosted game loads.

## When to revisit

When the site holds data the owner cannot afford to lose (backups), when real traffic passes the load-test
target, or when ads are applied for.
