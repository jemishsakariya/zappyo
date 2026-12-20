# The owner's launch steps

Everything the owner said on 2026-12-19 they would do themselves
([decision 0038](./decisions/0038-owner-launch-answers.md)), in the order it is needed, with the exact names
the code expects. Secrets go only into the server's environment file or GitHub's secret settings: never into
a chat, an email, a ticket or the repository.

Tick each line and write the date when it is done.

## 1. Now: GitHub

### 1.1 Require CI to pass on `main` (answer 17)

GitHub → the repository → **Settings → Rules → Rulesets → New ruleset → New branch ruleset**:

1. **Ruleset name:** `main: CI must pass`. **Enforcement status:** Active.
2. **Bypass list → Add bypass → Repository admin**, and set it to **Always allow**. The team commits straight
   to `main` with an admin account (decision 0037 and [README.md](./README.md) section 8, 2026-12-04); without
   the bypass those pushes would be refused. Pull requests, Dependabot's included, still need green checks.
3. **Target branches → Add target → Include default branch.**
4. Tick **Require status checks to pass**, then **Add checks** and add these nine, exactly as written (choose
   "GitHub Actions" as the source when asked):
   - `Format, lint, type-check, unit tests, build`
   - `Integration tests`
   - `Browser tests (website, Chromium)`
   - `Browser tests (scenarios, all browsers)`
   - `Lighthouse (website)`
   - `Docker images`
   - `Production stack check`
   - `Image scan (Trivy)`
   - `Dependency audit and secret scan`

   Do **not** add the three `Browser tests (admin, …)` checks: they run on `main` only, so a pull request would
   wait for them forever.
5. **Create.**

- [x] Done (date: 2026-12-20, by the owner; checked by the team: ruleset active with the nine checks)

### 1.2 Merge the Dependabot pull requests (answer 25)

Reviewed by the team on 2026-12-19: all six are safe (notes in
[plans/phase-8-production-hardening.md](./plans/phase-8-production-hardening.md), change log). For each one,
comment `@dependabot rebase`, wait for CI to go green, then merge. Merge the two `actions/cache` pull
requests together.

- [x] Done (date: 2026-12-20, merged by the team at the owner's request, each with every check green)

## 2. When the server exists

### 2.1 The environment file

Copy `infrastructure/production/production.env.example` to `/etc/zappyo/production.env` as its comments say,
and fill in every value. The ones the owner asked about:

| Variable | What to put | Where it comes from |
|---|---|---|
| `POSTGRES_APP_PASSWORD` (answer 16) | A new random value, different from `POSTGRES_PASSWORD`. Make it on the server with `openssl rand -hex 32` | The API and worker sign in to the database with it (BE-0044); the migrate step refuses to run without it |
| `SMTP_HOST` | `smtp.gmail.com` | Gmail (answer 11) |
| `SMTP_PORT`, `SMTP_SECURE` | `465` and `true` (already filled in) | |
| `SMTP_USER` | The full Gmail address | |
| `SMTP_PASSWORD` | A Gmail **app password**: Google Account → Security → turn on 2-Step Verification → App passwords → create one named "Zappyo". 16 letters; type them without spaces | |
| `EMAIL_FROM` | `Zappyo <the same Gmail address>`. Gmail sends from the signed-in address: another address is used only after adding it in Gmail under Settings → Accounts → "Send mail as" | A personal Gmail account sends about 500 emails a day at most; a Google Workspace account more |
| `BOT_CHECK_SITE_KEY`, `BOT_CHECK_SECRET_KEY` | The Turnstile keys (answer 12) | Cloudflare → Turnstile → Add widget: hostnames `zappyo.games` (and the staging host), widget mode Managed |
| `SENTRY_DSN` | The Sentry project's DSN, in `production.env` only; leave it empty in `staging.env` (answer 14) | sentry.io → the project → Settings → Client Keys (DSN) |
| `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_PURGE_TOKEN` (answer 13) | The zone id, and a token that can only purge the cache | [infrastructure/cloudflare/README.md](../infrastructure/cloudflare/README.md) section 7 |
| `BACKUP_*` | Leave empty: no backups (answer 4) | |

Staging uses its own copy (`/etc/zappyo/staging.env`) with its **own** value for every secret.

- [ ] Done (date: )

### 2.2 Deploy settings in GitHub (answer 15)

GitHub → Settings → **Secrets and variables → Actions**:

- **Secrets:** `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_PRIVATE_KEY`, `DEPLOY_SSH_KNOWN_HOSTS`
  (what each holds: [deployment.md](./deployment.md) section 7).
- **Variables:** `DEPLOY_PUBLISH_IMAGES` = `true`; `DEPLOY_SSH_PORT` and `STAGING_DOMAIN` only if they differ
  from the defaults in deployment.md section 7.

- [ ] Done (date: )

### 2.3 Cloudflare (free plan, answer 3)

Follow [infrastructure/cloudflare/README.md](../infrastructure/cloudflare/README.md). Everything is on the
free plan: every host is one label under `zappyo.games` (games `{gameKey}.zappyo.games`, staging
`staging.zappyo.games`, `staging-admin.zappyo.games`, …), so the free Universal certificate covers them all
and nothing needs to be bought ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)).
In short:

1. Add the site `zappyo.games` on the free plan and point the registrar's name servers to Cloudflare.
2. DNS: proxied `A` records for `@`, `www`, `admin`, `assets`, `uploads`, `staging`, `staging-www`,
   `staging-admin`, `staging-assets`, `staging-uploads`, and one proxied wildcard `*` (all games and
   previews). Never add a name two labels deep.
3. SSL/TLS: Full (strict); check Universal SSL is Active; create one Origin CA certificate for
   `zappyo.games` and `*.zappyo.games` and copy it to both certificate folders on the server.
4. Rules: the Origin Rule `staging to 8443`, the seven cache rules and the compression rule, exactly as
   written in the README (they match hosts by their first letter: games `g`, staging `s`).
5. Never give a new production host a name starting with `s` or `g`.

- [ ] Done (date: )

## 3. After the first deploy

### 3.1 In the admin panel

- **Consent tool (answer 9):** the website side is built (P8-FE-13,
  [FE-0036](./frontend/decisions/FE-0036-cookiebot-consent-adapter.md)). In Cookiebot:
  1. Create the account and add the website's domain (`zappyo.games`). Before choosing a plan, check its
     limits against the site's size: Cookiebot prices by the size of the site, and a free plan may not cover
     every page.
  2. Leave the categories as Cookiebot sets them: Zappyo treats **Statistics** as consent for Google
     Analytics and error tracking, and **Marketing** as consent for ads. Preferences is not used.
  3. Copy the **Domain Group ID** (Settings → Your scripts: the `data-cbid` value, like
     `12345678-90ab-cdef-1234-567890abcdef`). Do not paste Cookiebot's script into the site: the site adds
     it itself, without automatic blocking and from `consent.cookiebot.com` (not the EU address, which the
     security policy does not allow).
  4. In the admin panel, **Advertising → Consent**: turn asking on, choose **Cookiebot**, paste the Domain
     Group ID and save. The banner then shows on the website, with ads on or off.
  5. Open the site in a private window: the Cookiebot banner shows; Allow and Decline both work; the
     footer's "Cookie settings" opens it again.
- **Policy pages:** fill every `[OWNER: …]` placeholder (the legal name, address, country and contact email),
  have them checked if you can, then publish them (answer 21).

### 3.2 The structured-data check (answer 18)

Google's tools refuse automated use, so this is done by hand, in a browser:

1. Open <https://search.google.com/test/rich-results>. Enter a live page's address (home, a game page, a
   category page), or, before the site is live, choose **Code** and paste a sample page's HTML from the team.
2. Open <https://validator.schema.org/> and check the same pages the same way.
3. What to look for: no errors. Home shows `Organization` and `WebSite`; a game page `VideoGame` (with its
   rating once it has enough votes) and `BreadcrumbList`; a category page `BreadcrumbList`.
4. Save each result (a screenshot or the tool's "share" link) and send them to the team, who write them into
   the Phase 4 plan (P4-FE-03) and close Phase 4.

- [ ] Done (date: )

## 4. After the domain is registered

- **Public Suffix List** (answer 24): nothing to do. With every host one label under `zappyo.games` no
  entry is possible ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md) point 6).

## 5. After launch

- Apply for **AdSense** and **H5 Games Ads** when you want ads (answer 23).
- A second person follows the runbooks and the admin guide, checks real phones and tablets, and does a
  screen-reader pass (answer 20).
