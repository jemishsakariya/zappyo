# Security

The threats Zappyo faces and the protections we build. This is the project-wide view. Each area adds its own
detail: [backend/security.md](./backend/security.md), [frontend/security.md](./frontend/security.md),
[adminpanel/security.md](./adminpanel/security.md).

> **Status:** target design. Each protection is built in the phase named in the plans and is only "in
> place" once its tests pass.

## 1. The mindset

1. **Every uploaded game is hostile until proven otherwise — and still untrusted after that.** A clean
   malware scan does not make a game safe. Isolation is what keeps us safe.
2. **Defence in layers.** No single protection is relied on alone. Sandbox *and* separate origin *and*
   headers *and* validation.
3. **Least privilege.** Every person, process and credential gets only the access it needs.
4. **Validate everything that crosses a boundary.** Requests, uploads, job payloads, `postMessage` events,
   environment variables.
5. **Fail closed.** If a check cannot run (scanner down, permission unknown), the answer is "no".

## 2. What we protect

| Asset | Why it matters |
|---|---|
| Admin accounts and sessions | Full control of the platform |
| Visitors' browsers | A malicious game or ad must not harm our visitors |
| Player accounts and personal data | Privacy and trust |
| The game catalogue and its files | The product itself; games live only in our storage |
| Ad provider accounts and credentials | Revenue; a policy violation can get the account banned |
| Search reputation | Spam or malware on our domain damages ranking |
| The server and its data stores | Everything runs on them |

## 3. Who might attack

| Actor | What they want |
|---|---|
| A malicious game uploader or submitter | Run code against our visitors or admins, steal sessions, mine, phish, redirect |
| An anonymous internet attacker | Break in, deface, steal data, abuse forms, knock the site offline |
| A bot or spammer | Flood forms, fake plays and ad clicks, scrape |
| A compromised or careless admin account | Do damage from inside |
| A compromised third-party script or dependency | Run inside our pages or build |

## 4. Threat model

### 4.1 Uploaded and external games

| Threat | Protection |
|---|---|
| Game script reads our cookies or calls our API as the visitor | Each game has its own origin under `play.zappyo.games`; our cookies are `__Host-` (host-only) and HTTP-only, so a game can neither read nor overwrite them; a request a game sends to our hosts is refused by the exact `Origin` check and the CSRF token ([decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md)) |
| Game abuses sharing the `zappyo.games` site: reads cookies that ad or consent scripts set for the whole domain, or floods the visitor with cookies for `zappyo.games` | Zappyo never sets a cookie with a `Domain` attribute and reads only its own cookie names; games are reviewed before publishing and can be disabled at once; apply for a Public Suffix List entry for `play.zappyo.games`. A known risk, listed in decision 0016 |
| One game reads another game's saved data | One subdomain per game, so one origin per game |
| Game navigates the whole page away (phishing) | Iframe `sandbox` without top-navigation permission; popups and downloads restricted |
| Game uses camera, microphone, location, payments | Restrictive `Permissions-Policy` and iframe `allow` list; a capability is granted per game only when configured |
| Game loads or sends data to unknown servers | Per-game Content Security Policy with an external network allowlist |
| Game sends fake messages to the page | Every `postMessage` is checked: origin, source window, schema, session id, and whether the game has that capability |
| Game tricks the page into giving it secrets | The page never sends tokens or personal data to a game — there is nothing to steal |
| Draft or unreviewed build is reachable by guessing a URL | Preview hosts need a short-lived signed token; unpublished builds are not served on public game hosts |
| A published game turns out to be bad | Emergency disable switch per game takes effect immediately |
| External iframe game changes after approval | Allowed-domain list, HTTPS only, sandboxed iframe, periodic availability check, the same emergency disable |

### 4.2 The upload pipeline

| Threat | Protection |
|---|---|
| ZIP entry escapes the target folder (`../../etc/…`) | Every entry path is normalised and rejected if it leaves the build folder |
| ZIP bomb | Limits on total extracted size, file count, single-file size and compression ratio, checked while streaming |
| Symlinks, device files, absolute paths | Rejected |
| Malware | ClamAV scan in the worker, plus our own checks for suspicious scripts |
| Server-side code in the archive (PHP, shell scripts…) | Never executed: builds are stored as static files only. Disallowed file types are rejected |
| Huge upload exhausts the API | Files go straight to storage through signed multipart URLs with size limits; the API only handles metadata |
| Someone uploads without permission | Upload sessions are created only for a logged-in admin with `builds.upload`, or a rate-limited submission flow; signed URLs are short-lived and scoped to one key |
| File is swapped after scanning | Checksums recorded at upload and verified before extraction; processed builds are immutable |
| Half-processed files left around | Processing writes to a temporary location and cleans up on failure; a scheduled job removes leftovers |

### 4.3 The public website and API

| Threat | Protection |
|---|---|
| Cross-site scripting (XSS) | React escaping by default; all rich text sanitised on save and on render; strict Content Security Policy; no inline scripts from CMS content |
| Cross-site request forgery (CSRF) | Exact `Origin` check and a CSRF token on every state-changing request. `SameSite` cookies help against other sites but are **not** counted on, because game hosts are the same site |
| SQL injection | Prisma parameterised queries only; no string-built SQL |
| Brute-force login, credential stuffing | Rate limits per IP and per account, growing delays, lockout with notification |
| Form spam (contact, submission, report, player registration) | Rate limits, bot protection (Cloudflare Turnstile, [decision 0029](./decisions/0029-cloudflare-turnstile-for-public-forms.md); the API checks registration from P6-PL-03 and each Phase 6 form as it is built), email verification for submissions |
| Scraping and denial of service | Cloudflare in front of every domain; rate limits; pagination with a maximum page size; request timeouts |
| Draft or hidden content leaks | Public endpoints return published data only and answer `404` for everything else |
| Data leaks through error messages | One error handler; public responses never include stack traces, SQL or paths |
| Fake plays to push a game up "trending" | Bot filtering and rate limits on analytics events; trending uses deduplicated activity |
| Open redirects | Redirect targets are validated; admin-managed redirects only |

### 4.4 The admin panel

| Threat | Protection |
|---|---|
| Stolen admin password | argon2id hashing, rate limit and lockout; optional TOTP two-factor that each admin turns on from My account ([0019](./decisions/0019-optional-admin-two-factor.md)). An account without it relies on its password: an accepted risk, and Super Admins are advised to turn it on |
| Stolen admin session | HTTP-only, Secure, host-only cookie; session expiry and idle timeout; logout everywhere; new login alerts |
| Admin does something they should not | Fine-grained permissions checked on the server for every route; the UI hiding a button is never the protection |
| Nobody knows who did what | Audit log of every sensitive action with who, what, when, before and after |
| Admin previews a malicious game | Preview runs on the game domain in a sandboxed iframe; the admin cookie is host-only, so the game never sees it, and any request the game sends to the admin site is refused by the `Origin` check and the CSRF token |
| Malicious HTML in a submission or contact message | Shown as plain text or sanitised; never rendered raw |
| Arbitrary script injected through CMS or ad settings | No free-form script fields; ads only through reviewed provider adapters with validated ids |
| The admin panel is found by search engines or attackers | `noindex`; separate host; can be placed behind Cloudflare Access or an IP allowlist |

### 4.5 Infrastructure and supply chain

| Threat | Protection |
|---|---|
| Secrets leak through the repository | Secrets only in environment variables; `.env` files ignored by Git; secret scanning in CI |
| Database, Redis or Garage reachable from the internet | They listen on the private Docker network only |
| Vulnerable dependency | Dependency audit in CI; pinned versions; regular updates |
| Server compromise or data loss | Minimal open ports, SSH keys only, automatic security updates, tested backups of PostgreSQL and Garage (decision 0033: dumps encrypted with age to public keys only, the private key never on the server; a backup key without the quarantine bucket; restore proved by `pnpm backup:check`). The setup script (`infrastructure/production/setup-server.sh`, decision 0032) sets the first three: ufw and Docker's `DOCKER-USER` chain let only Cloudflare reach 80 and 443, SSH takes keys only and no root login. The deploy key can run Docker, so it is a production secret (a GitHub secret), and the workflow checks the server's pinned host key |
| Provider credentials stolen from the database | Sensitive settings encrypted at rest with a key that is not in the database |
| Container escape | Containers run as non-root users with read-only file systems where possible |

## 5. Protections by layer

### Browser and headers

| Header | Main site | Admin site | Game hosts |
|---|---|---|---|
| `Strict-Transport-Security` | Yes | Yes | Yes |
| `Content-Security-Policy` | Strict; allows the game domain in `frame-src` and approved ad and consent providers | Stricter; no third-party scripts, no ads | Per-game policy with its network allowlist |
| `X-Content-Type-Options: nosniff` | Yes | Yes | Yes |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `no-referrer` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | Restrictive | Restrictive | Restrictive; widened per game only when configured |
| `X-Frame-Options` / `frame-ancestors` | Cannot be framed by others | Cannot be framed | May be framed only by our site (and admin preview) |
| `X-Robots-Tag` | — | `noindex, nofollow` | `noindex` |
| `Origin-Agent-Cluster: ?1` | Yes | Yes | — |
| `Cross-Origin-Opener-Policy` / `Embedder-Policy` | Not set globally | Not set | Only for games that need cross-origin isolation, as a per-game option |

Cross-origin isolation can break ads and embeds, so it is a per-game runtime option that is tested with ads,
never a global setting.

### Sessions and passwords

- Passwords hashed with argon2id.
- Session id in an HTTP-only, Secure, SameSite=Lax, host-only cookie. The server stores the session; the
  cookie holds only a random id.
- Separate cookies, tables and sites for admins and players.
- Sign-up, login and forgot-password never tell whether an email has an account
  ([BE-0020](./backend/decisions/BE-0020-player-account-rules.md)).
- Optional TOTP for admins, with recovery codes: off by default, turned on and off on My account
  ([0019](./decisions/0019-optional-admin-two-factor.md)).
- Details: [backend/auth-and-permissions.md](./backend/auth-and-permissions.md).

### Data

- Collect the minimum personal data. Anonymous play needs none.
- Analytics is first-party and privacy-conscious; IP addresses are not stored raw.
- Data retention periods are defined per table and enforced by a scheduled job.
- Consent is collected before non-essential cookies, optional analytics or personalised ads.

### Logs and monitoring

- Logs are structured JSON (Pino). The API's logger redacts passwords, tokens, cookies, `authorization` and
  the other keys in its `REDACTED_KEYS`; a unit test keeps that list inside the error-tracking scrubber's.
- **Error tracking is hosted Sentry, errors only** ([decision 0031](./decisions/0031-phase-8-production-rules.md)
  section 5, [BE-0040](./backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)). Only
  `@zappyo/monitoring` imports Sentry (an ESLint rule). Its scrubber runs on every event, server and browser:
  no cookies, no `authorization` or any header off a short list, no query strings, no request bodies, no
  user, no breadcrumbs, no local variables; email and IP addresses in text become `[email]` and `[ip]`.
  No tracing and no replay. Without `SENTRY_DSN` nothing is sent.
- The website's browser SDK loads only after analytics consent, and Sentry's ingest host is in a
  `connect-src` only while a DSN is set
  ([FE-0032](./frontend/decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md)).
- Content Security Policy violations go to our own `POST /v1/security/csp-reports`, never to a third party;
  the API keeps only the directive, the blocked host and the page path
  ([BE-0041](./backend/decisions/BE-0041-operations-health-check-and-csp-reports.md)).
- The website's policy is enforced, not report-only, since P8-FE-07; its built client bundle is scanned in
  CI for secrets, server-only code and source maps; the bot-check widget is the one third party a page loads
  before consent, and only on the pages with a protected form
  ([FE-0034](./frontend/decisions/FE-0034-enforced-content-security-policy.md)).
- Alerts (queues, failed jobs and builds, disk, backups, certificate, ClamAV signatures) come from the
  worker's `check-operations-health` job through Sentry; see [deployment.md](./deployment.md) section 10.

## 6. Privacy and compliance notes

- A Google-certified consent tool is required before serving ads to EU and UK visitors.
- Child-directed content must not get personalised ads; games carry a content classification to support this.
- `ads.txt` is managed from the admin panel.
- The policy pages (Privacy, Terms, Cookies and the rest) are written by the team from standard practice,
  at the owner's request.
- **A professional legal review is required before launch.** The owner asked the team to decide
  (2026-12-05). A lawyer reviews the pages with legal weight — Privacy Policy, Cookie Policy, Terms of Use,
  Developer Terms, Submission Guidelines, and Copyright and Takedown — and the rule for what may run before
  consent in each region. Why: the site shows ads, needs consent in the EU and UK, will have children among
  its players, and accepts games from other people. These are the places where a mistake is costly. The
  other pages (About, FAQ, Disclaimer, Advertising Policy, Community Guidelines, Content Reporting Policy)
  are published after the team's own review.
- Copyright complaints have a defined path: the game report form, the takedown policy page and the
  emergency disable switch.

## 7. When something goes wrong

| Situation | First action |
|---|---|
| A live game is malicious or broken | Use the per-game emergency disable; it stops serving immediately |
| An ad provider problem or policy warning | Use the global "all ads off" switch |
| An admin account is suspected stolen | Disable the account, end all its sessions, review the audit log |
| A secret has leaked | Rotate it, redeploy, review access logs |
| Data loss | Restore from backup following [deployment.md](./deployment.md) |

Every incident ends with a short written note: what happened, how it was found, what was changed so it does
not happen again.

## 8. Security checklist for every change

- [ ] All new inputs are validated with a Zod schema.
- [ ] New admin routes declare a permission; new public routes return published data only.
- [ ] No secret, token or personal data is logged, returned to the browser or sent to a game.
- [ ] Any user-supplied HTML is sanitised; any user-supplied URL is validated.
- [ ] State-changing routes are covered by CSRF protection and a rate limit where abuse is possible.
- [ ] Sensitive actions write to the audit log.
- [ ] New third-party scripts or network calls are justified, recorded and allowed in the CSP on purpose.
- [ ] Tests cover the "not allowed" path, not only the happy path.
