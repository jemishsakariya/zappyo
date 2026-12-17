# Authentication and Permissions

How people log in, how sessions work, and how the API decides who may do what. We build this ourselves
([decision 0007](../decisions/0007-self-built-session-auth.md)). Cross-cutting rules are in
[../security.md](../security.md) and [../api-design.md](../api-design.md).

> **Status (checked against the code at the final docs pass, P8-BE-14, 2026-12-17):** built and tested.
> Admins (Phase 1): login, sessions (PostgreSQL with a Redis copy), the session cookie, logout, my sessions,
> optional two-factor (on, off, status) and recovery codes, account lockout, password reset and invites, and
> the admin route guard with its startup check (`apps/api/src/modules/admin-auth/`, `admin-users/`,
> `apps/api/src/common/auth/`). Players (Phase 3, P3-BE-09 to P3-BE-14): register (with the bot check since
> P6-PL-03), email confirmation, login, logout, sessions, forgotten, reset and changed passwords, the player
> guard, and account name, preferences and deletion (`apps/api/src/modules/player-auth/`,
> `apps/api/src/common/auth/player-session.ts`). Every admin route is checked without a session, with a
> session waiting for two-factor, with a player's session and without the permission by
> `test/integration/admin-route-guard.integration.test.ts`. Emails (invites, resets, confirmations) are
> queued and sent in tests through Mailpit; real delivery is **blocked** on the owner's Gmail details.

## 1. Two kinds of account, fully separate

| | Admin | Player |
|---|---|---|
| Table | `admin_users` | `player_users` |
| Session table | `admin_sessions` | `player_sessions` |
| Cookie | `__Host-zappyo_admin` on the admin site | `__Host-zappyo_session` on the public site |
| Routes | `/v1/admin/…` | `/v1/auth/…`, `/v1/me/…` |
| Two-factor | Optional, off by default; each admin turns it on (TOTP, [0019](../decisions/0019-optional-admin-two-factor.md)) | None |
| How created | Invited by an admin with `admin-users.manage` | Self-registration, when the `registration` setting is on |
| Session plugin | `adminSession` | `playerSession` |

The public site has one more cookie, `__Host-zappyo_voter` (`zappyo_voter` over plain http): a random id,
kept 400 days, that lets a visitor without an account vote once per game. It is no session and opens nothing
([BE-0022](./decisions/BE-0022-ratings-and-the-anonymous-voter.md)).

A player session can never open an admin route, and an admin session means nothing on a player route. They
are checked by different plugins that read different cookies and different tables
([BE-0002](./decisions/BE-0002-separate-admin-and-player-accounts.md)).

## 2. Passwords

- Hash: **argon2id**. Parameters are constants in one file (`common/crypto/password.ts`) and start from the
  current OWASP recommendation (argon2id, 19 MiB memory, 2 iterations, 1 lane). Each hash stores its own parameters, so they can be raised later; a login
  with an old hash re-hashes the password with the new parameters.
- Rules: minimum 12 characters for admins, 8 for players; maximum 128; checked against a list of very common
  passwords. No forced character classes.
- Passwords are never logged, never returned, never stored anywhere except as the hash.
- Comparing always runs the hash function, even when the email does not exist, so the response time does not
  reveal which emails are registered.

## 3. Sessions

| Step | What happens |
|---|---|
| Create | Generate a 256-bit random token. Store its SHA-256 hash in the session table. Send the raw token in the cookie. |
| Check | Hash the cookie value, look the session up (Redis first, then Postgres), check it is not expired or revoked and the account is active. |
| Touch | Update `last_seen_at` at most once per minute. |
| Rotate | A new token is issued when the session changes level (after the two-factor code succeeds) and after a password change. A password-only sign-in starts a new full session with its own new token. |
| End | Logout or revocation sets `revoked_at` and deletes the Redis entry. |

Postgres is the record of truth; Redis only speeds up lookups
([BE-0003](./decisions/BE-0003-sessions-in-postgres-with-redis-cache.md)).

| Setting (configurable) | Admin default | Player default |
|---|---|---|
| Idle timeout | 2 hours | 30 days |
| Absolute lifetime | 12 hours | 90 days |
| Pending two-factor session lifetime | 10 minutes | — |

Admin sessions end at once when: the admin logs out, the password changes, a manager resets two-factor, the
account is disabled, or its roles change (permissions are re-read). Turning two-factor on (or moving it to a
new phone) ends the admin's other sessions; the one that turned it on stays. On My account an admin can end
one of their other sessions (`DELETE …/auth/sessions/{sessionId}`) or all of them (`POST
…/auth/sessions/end-others`), and a manager can end all of another admin's sessions. Changing one's own name
(`PATCH …/auth/profile`) ends nothing: every open session reloads the admin on its next request.

## 4. Cookies

```text
Set-Cookie: __Host-zappyo_admin=<token>; Path=/; Secure; HttpOnly; SameSite=Lax
```

- The `__Host-` prefix forces `Secure`, `Path=/` and **no `Domain`**. The cookie belongs to exactly one
  host. The admin cookie exists only on the admin site, the player cookie only on the public site.
- This works because browsers reach the API on the same origin as the page
  ([decision 0008](../decisions/0008-same-origin-api-through-the-proxy.md)).
- No cookie of ours is ever sent to the game domain, and games cannot read or overwrite them. Game hosts
  are the same *site* as ours, though, so the browser **does** attach our cookies to requests a game sends
  to our hosts. `SameSite` does not stop that; the CSRF rules below do
  ([decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md)).
- We never set a cookie with a `Domain` attribute. The API reads only its own cookie names and ignores
  every other cookie.
- The admin cookie value is the 43-character base64url token; anything else is ignored without a lookup.
  The cookie's `Max-Age` is the time left until the session's `expires_at`.
- In local development over plain `http://localhost`, the cookie name drops the `__Host-` prefix and the
  `Secure` flag. This is the only difference and is controlled by one config value.

## 5. CSRF

For every `POST`, `PATCH`, `PUT`, `DELETE` that carries a session cookie:

1. The `Origin` header must equal the site's own origin (from config). A missing or different origin is
   refused.
2. The `X-CSRF-Token` header must match the token tied to the session. The client gets the token from
   `GET …/auth/session`. Only its hash is stored. The token is derived from the raw session token
   (`sha256("zappyo-csrf:" + token)`), so the server can return it on every session read and every open tab
   shares it; a page that cannot read the HTTP-only cookie cannot compute it.

Built in `apps/api/src/common/auth/csrf.ts` as one hook for every `POST`, `PATCH`, `PUT` and `DELETE` under
`/v1/`, so a route cannot forget it. The expected origin is `ADMIN_ORIGIN` for `/v1/admin/…` and `WEB_ORIGIN`
for every other route; the comparison is exact, so a game host, the other site or a missing header is
refused. Server-side code of the website or admin panel that sends such a request to the API must set the
`Origin` header itself (browsers set it automatically).

Requests with no session (login, registration, contact form, submissions) cannot carry a session token, so
they rely on the `Origin` check, rate limiting and the bot check. Routes marked `public` check only the
origin even when a session cookie is present. (`SameSite=Lax` adds nothing against game
hosts, which are the same site.) Failures return
`403 CSRF_FAILED`.

One kind of route skips the check: `config: { browserReport: true }`, today only
`POST /v1/security/csp-reports`. Browsers send CSP reports by themselves, often without an `Origin`; the
route reads no session and changes nothing but a log line
([BE-0041](./decisions/BE-0041-operations-health-check-and-csp-reports.md)).

## 6. Admin login flow

```mermaid
sequenceDiagram
    participant B as Admin browser
    participant A as API
    B->>A: POST /v1/admin/auth/login (email, password)
    A->>A: rate limit, lockout check, argon2id verify
    alt wrong credentials
        A-->>B: 401 INVALID_CREDENTIALS (same message for any failure)
    else two-factor off (the default)
        A-->>B: 200 { next: "SIGNED_IN" } + an ACTIVE session
    else two-factor on
        A-->>B: 200 { next: "VERIFY_TOTP" } + session in PENDING_TOTP
        B->>A: POST /totp/verify (code or recovery code)
        A-->>B: 200 { method, recoveryCodesLeft } + session becomes ACTIVE, token rotated
    end
```

Two-factor is optional and off for every new admin ([0019](../decisions/0019-optional-admin-two-factor.md)).
A `PENDING_TOTP` session can call only the session read, logout and `POST …/totp/verify`. Every other
admin route answers `401 TOTP_REQUIRED`. A password-only sign-in clears the failure count like any full
sign-in and is audit-logged as `auth.login.succeeded` with `method: password`.

## 7. TOTP two-factor

- Standard TOTP: 6 digits, 30-second step, SHA-1 (what authenticator apps support). A window of one step
  before and after is accepted.
- **Turning it on** (My account, a full session only): `POST …/totp/enrol` creates the secret on the
  server, keeps it **encrypted** (AES-256-GCM with `ENCRYPTION_KEY`) in `totp_pending_secret_encrypted` and
  returns it with the `otpauth://` link; the admin panel draws the QR code from that link.
  `POST …/totp/confirm` with a first code makes it the real secret, sets `totp_enrolled_at`, returns ten
  recovery codes once and ends the admin's other sessions. The same two calls move two-factor to a new
  phone.
- **Turning it off:** `POST …/totp/disable` with the password again (a wrong one counts toward the
  lockout) deletes the secret, a pending secret and every recovery code, and is audit-logged
  (`auth.two_factor.disabled`).
- **Status:** `GET …/totp` answers `{ isEnabled, enabledAt, recoveryCodesLeft }` for My account.
- A code can be used only once: the last accepted time step is stored in `admin_users.totp_last_used_step`
  and claimed with a conditional update (`… WHERE totp_last_used_step < step`), so two requests with the
  same code cannot both pass, even after a Redis restart.
- `POST …/totp/verify` answers `200` with `{ method, recoveryCodesLeft }` (`TOTP` or `RECOVERY_CODE`, and
  how many unused recovery codes remain) and sets the cookie with the new, full session token. A wrong code
  is `401 INVALID_CREDENTIALS`.
- The TOTP and recovery-code primitives are in `apps/api/src/common/crypto/totp.ts` (otpauth); the flows
  are in `modules/admin-auth/totp.service.ts`.
- Wrong codes count toward the same lockout as wrong passwords.
- **Recovery codes:** 10 single-use codes like `k7m2q-9xw4p`, shown once at enrolment, stored hashed (case,
  spaces and the hyphen do not matter when typing one). Regenerating replaces all
  of them and needs the password again; it is refused (`409 INVALID_STATE_TRANSITION`) while two-factor is
  off.
- **Lost device:** the admin signs in with a recovery code and sets two-factor up again on My account. With
  no codes left, an admin with `admin-users.manage` resets the user's two-factor, which turns it off: the
  user signs in with the password and may turn it on again. The reset is audit-logged and ends the user's
  sessions.
- The last active Super Admin cannot be disabled, deleted or stripped of the role.

## 8. Brute-force protection

| Layer | Rule (defaults, configurable) |
|---|---|
| Per IP | 10 login attempts per 10 minutes |
| Per account | 5 failed attempts → locked for 15 minutes; the lock time doubles on repeat, up to 24 hours |
| Response | Always the same message and similar timing for "no such email", "wrong password" and "locked" |
| Alert | Repeated lockouts are logged at `warn` and audit-logged |
| Password reset and invite | Limited per IP and per email |

The per-IP counter is the `admin-login` rate-limit bucket in Redis. The account side is saved on the
account only, so a Redis flush or restart unlocks nobody (`apps/api/src/modules/admin-auth/lockout.ts`):

- Every wrong password and every wrong two-factor or recovery code adds one to `failed_login_count`, with
  a conditional update, so requests at the same time cannot skip the limit.
- At the limit the account gets `locked_until`, the count starts again and `lock_count` goes up by one.
  The next lock lasts `15 minutes × 2^lock_count`, at most 24 hours.
- During a lock every login and code is refused with the same answer as a wrong one, even when right.
  Attempts during a lock do not count.
- A full sign-in (the password when two-factor is off, the code when it is on) clears the count, the lock
  and `lock_count`. When two-factor is on, a right password alone does not, so the password cannot be used
  to keep guessing codes.
- A lock is logged at `warn` and audit-logged (`auth.account.locked`).
- The numbers are `DEFAULT_LOCKOUT_POLICY`; `buildApp({ lockoutPolicy })` takes others (tests do).

## 9. Password reset and invites

1. The user asks for a reset with their email. The API always answers `200` with the same text.
2. If the account exists, a random token is created, its hash stored with a 30-minute expiry, and an email
   job is queued with a link to the reset page.
3. The reset endpoint checks the hash, expiry and "not used", sets the new password, marks the token used,
   and ends all sessions of that account.
4. Admin invites work the same way with purpose `INVITE` and a 72-hour expiry. The invited admin sets a
   password and signs in with it; two-factor is off until they turn it on.

Tokens are single-use and stored hashed. A reset never bypasses two-factor for an admin who has it on: the
next sign-in still asks for the code.

How it is built (`apps/api/src/modules/admin-auth/password.*`):

- Forgot: limited per IP and per email. Only an active account with a password gets a link; an invited
  admin is sent a new invite by an admin instead ("Resend invite"). A new link removes the older unused
  ones. The email is queued without waiting, so the answer does not depend on the queue.
- Reset: the token is claimed inside the transaction that saves the password, so of two requests with the
  same token only one wins. Saving a password also clears the lockout and removes every other unused
  reset and invite token. All sessions end; no session is started.
- Change: needs the current password (a wrong one counts toward the lockout). Other sessions end and this
  session gets a new token with the same expiry (`sessions.renewToken`).
- Audit: `auth.password.reset_requested`, `auth.password.reset`, `auth.invite.accepted`,
  `auth.password.changed`, `auth.password.change_failed`.

## 10. Permissions

A permission is one allowed action, written `resource.action`. This list is fixed in code and seeded into
the `permissions` table. The admin panel uses the same names to show or hide controls.

| Permission | Allows |
|---|---|
| `dashboard.view` | See the admin dashboard |
| `games.view` | See games and their builds |
| `games.create` | Create and duplicate games |
| `games.edit` | Edit game details, content, media, runtime config |
| `games.delete` | Soft delete and restore games |
| `games.publish` | Publish, schedule, unpublish, archive, emergency disable |
| `games.preview` | Get a private preview URL for a build |
| `builds.upload` | Upload builds, retry, cancel, override detection |
| `builds.activate` | Make a build active (publish a version or roll back) |
| `builds.delete` | Delete inactive builds |
| `categories.manage` | Create, edit, reorder, merge, delete categories |
| `tags.manage` | Create, edit, merge, delete tags |
| `collections.manage` | Manage curated collections |
| `media.manage` | Upload and manage media assets |
| `submissions.view` | See developer submissions and developers |
| `submissions.review` | Add notes, request changes, approve, reject, convert |
| `pages.manage` | Manage CMS pages |
| `blog.manage` | Manage blog posts, authors, blog categories and tags |
| `faqs.manage` | Manage FAQ groups and questions |
| `navigation.manage` | Manage header, sidebar and footer menus |
| `homepage.manage` | Manage homepage sections |
| `seo.manage` | Manage SEO settings, per-page metadata and SEO reports |
| `redirects.manage` | Manage URL redirects |
| `ads.view` | See ad configuration and reports |
| `ads.manage` | Change providers, placements, units, campaigns, ad settings |
| `analytics.view` | See analytics reports |
| `reports.manage` | Handle game problem reports |
| `contact.manage` | Handle contact messages |
| `settings.manage` | Change global platform settings |
| `admin-users.manage` | Manage admin accounts, roles and two-factor resets |
| `audit-logs.view` | See the audit log |

### Built-in roles

Roles are bundles of permissions. These eight are seeded as system roles. Custom roles can be created.
An admin may hold several roles; the result is the union of their permissions.

Columns: **SA** Super Admin · **AD** Administrator · **GM** Game Manager · **CM** Content Manager ·
**SEO** SEO Manager · **AM** Advertising Manager · **SR** Submission Reviewer · **AV** Analytics Viewer.

| Permission | SA | AD | GM | CM | SEO | AM | SR | AV |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `dashboard.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `games.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `games.create` | ✓ | ✓ | ✓ | | | | ✓ | |
| `games.edit` | ✓ | ✓ | ✓ | | | | | |
| `games.delete` | ✓ | ✓ | ✓ | | | | | |
| `games.publish` | ✓ | ✓ | ✓ | | | | | |
| `games.preview` | ✓ | ✓ | ✓ | | | | ✓ | |
| `builds.upload` | ✓ | ✓ | ✓ | | | | | |
| `builds.activate` | ✓ | ✓ | ✓ | | | | | |
| `builds.delete` | ✓ | ✓ | ✓ | | | | | |
| `categories.manage` | ✓ | ✓ | ✓ | | ✓ | | | |
| `tags.manage` | ✓ | ✓ | ✓ | | ✓ | | | |
| `collections.manage` | ✓ | ✓ | ✓ | ✓ | | | | |
| `media.manage` | ✓ | ✓ | ✓ | ✓ | | ✓ | | |
| `submissions.view` | ✓ | ✓ | ✓ | | | | ✓ | |
| `submissions.review` | ✓ | ✓ | | | | | ✓ | |
| `pages.manage` | ✓ | ✓ | | ✓ | | | | |
| `blog.manage` | ✓ | ✓ | | ✓ | | | | |
| `faqs.manage` | ✓ | ✓ | | ✓ | | | | |
| `navigation.manage` | ✓ | ✓ | | ✓ | | | | |
| `homepage.manage` | ✓ | ✓ | ✓ | ✓ | | | | |
| `seo.manage` | ✓ | ✓ | | | ✓ | | | |
| `redirects.manage` | ✓ | ✓ | | | ✓ | | | |
| `ads.view` | ✓ | ✓ | | | | ✓ | | ✓ |
| `ads.manage` | ✓ | ✓ | | | | ✓ | | |
| `analytics.view` | ✓ | ✓ | ✓ | | ✓ | ✓ | | ✓ |
| `reports.manage` | ✓ | ✓ | ✓ | | | | | |
| `contact.manage` | ✓ | ✓ | | ✓ | | | | |
| `settings.manage` | ✓ | ✓ | | | | | | |
| `admin-users.manage` | ✓ | | | | | | | |
| `audit-logs.view` | ✓ | ✓ | | | | | | |

This mapping is a starting point. The owner can change the bundles; system roles stay editable in their
permissions but cannot be deleted. Super Admin always has every permission, and its role cannot be changed.

### Managing accounts and roles (`apps/api/src/modules/admin-users/`)

- **No gaining power through `admin-users.manage`:** an admin can give or take away only roles (and put
  into or take out of a role only permissions) that they hold themselves, and can manage (edit, disable,
  enable, reset two-factor, sign out everywhere, send a reset link) only admins whose permissions they
  hold. Super Admins hold everything.
- **The last Super Admin:** a change that would leave no active Super Admin who can sign in (active, not
  deleted, password set) is refused with `LAST_SUPER_ADMIN`. The check locks the Super Admin role row
  (`SELECT … FOR UPDATE`) so two requests cannot each remove a different one.
- Nobody can disable their own account, reset their own two-factor, sign themselves out everywhere or send
  themselves a reset link from the admin users screen: My account has their own tools for that.
- A manager can send another admin the same 30-minute reset link "Forgot password" sends (only to an active
  admin with a password), and end every session of that admin (a lost or shared device).
- A role change, a disable or a two-factor reset ends every session of that admin after the change is
  saved. A change to a role's permissions keeps sessions open but drops their cached copies, so every
  holder's next request uses the new permissions.
- An invite creates the account without a password and a 72-hour `INVITE` token; the link is
  `ADMIN_ORIGIN/reset-password?token=…`, sent by email (section 9). "Resend invite" replaces the link.
- Every change is audit-logged in its own transaction (`admin_users.*`, `roles.*`).

### How a route declares its permission

```ts
app.post('/v1/admin/games/:gameId/publish', {
  schema: { /* … */ },
  config: { permission: 'games.publish' },
  handler: /* … */,
});
```

- The permission guard runs before the handler: session must be `ACTIVE`, account active, and the admin's
  permission set (cached with the session) must contain the route's permission. Otherwise `403 FORBIDDEN`.
- Routes any logged-in admin may use (own session, own password) set `config: { permission: 'authenticated' }`.
  This is a deliberate marker, not a missing value. A route whose permission depends on the request, or that
  accepts one of several permissions, also uses it, and its service checks the real permission: upload
  sessions (`builds.upload` or `media.manage` by purpose), the media list (`media.manage`, `games.edit`,
  `categories.manage` or `collections.manage`, for the media picker) and the admin category tree (`categories.manage` or
  `games.view`, for the game table's filter and the editor's category picker).
- Two more markers: `'any-session'` for routes a session still waiting for the two-factor code may call
  (session read, logout, `POST …/totp/verify`) and `'public'` for routes with no session at all (login, forgot and
  reset password). Without a session the guard answers `401 UNAUTHENTICATED`; a session that has not passed
  two-factor gets `401 TOTP_REQUIRED` on any other route; a missing permission is `403 FORBIDDEN`.
- The guard lives in `common/auth/permission-guard.ts` and puts the checked session on
  `request.adminSession`.
- The guard's `onRoute` hook checks every `/v1/admin/` route as it is registered: without a valid
  `config.permission` (a real permission key or one of the three markers) registering it throws, so the API
  refuses to start. The guard is therefore registered before any module's routes. `app.adminRoutes` lists
  every admin route with its access; `test/integration/admin-route-guard.integration.test.ts` walks that
  list and checks the refusals (`401` without a session, `401 TOTP_REQUIRED` before two-factor, `403`
  without the permission) for every route, so a new route is covered without a new test.
- Checks happen in the API, always. Hiding a button in the admin panel is only for comfort.
- Services check **ownership or state** rules where needed; the guard only checks the permission.
- Never check role names in code. Check permissions.

## 11. Player authentication

Player auth uses the same building blocks (argon2id, hashed session tokens, CSRF, rate limits) with these
differences:

| Topic | Player rule |
|---|---|
| Registration | Open only when the `registration` setting is on. Needs email verification before login-only features (cloud favorites, progress) work. |
| Two-factor | Not offered at launch. |
| Sessions | Long-lived (30 days idle, 90 days absolute). "Log out everywhere" is available. |
| Permissions | None. A player can only reach their own data under `/v1/me`. Every query filters by the session's `player_user_id`. |
| Anonymous visitors | No account and no session. Favorites and recently played stay in the browser. On login the browser lists are merged into the account once. |
| Account deletion | The player can delete their account (with the password). Favorites, history, progress and ratings tied to it are removed, the game counters lowered, and the account row itself deleted ([BE-0024](./decisions/BE-0024-player-account-settings-and-deletion.md)). |
| Games | A game never receives the session token or any player identity. SDK calls such as save-progress go game → host page (`postMessage`) → API. |

How it is built (P3-BE-09, [BE-0020](./decisions/BE-0020-player-account-rules.md)):

- **Register** answers the same for a new and a used email; a used email gets an "account exists" email
  with links to log in and reset the password. A new account starts unconfirmed with a 24-hour confirmation
  link (`/verify-email?token=…` on the website). Registering does not log in. Closed (`403
  REGISTRATION_CLOSED`) while the `registration` setting is off.
- **Unconfirmed accounts may log in**; the session's `isEmailVerified` tells the features that need a
  confirmed email. `POST /v1/auth/verify-email/resend` sends a new link. A password reset confirms the email.
- **Login** gives one answer for every failure and always runs the hash; limited per address and per email.
  No lockout: the per-email limit plays that part. A new login ends the browser's previous session.
- **Sessions** as in section 3, in `player_sessions`, with a 60-second Redis copy (`sess:player:{hash}`).
- **Routes** declare `config.player`: `'required'` (401 without a session) or `'optional'`. Only those read the
  cookie, and they answer `no-store`. Startup checks: every `/v1/me/` route is `'required'`; no admin route
  reads the player session. The CSRF hook checks the player session's token like the admin one.
- **Forgot** answers the same for every email; an active account gets a 30-minute link
  (`/reset-password?token=…`). **Reset** sets the password once, confirms the email and ends every session.
  **Change** needs the current password, ends the other sessions and renews this one's token. **Log out
  everywhere** ends them all.
- Registration requires the bot check (Turnstile, `config: { botCheck: true }`, P6-PL-03) besides its
  rate limit.
- **Account** (P3-BE-14, [BE-0024](./decisions/BE-0024-player-account-settings-and-deletion.md)): the
  session and the player answers carry `preferences` (`{ theme }`). `PATCH /v1/auth/account` changes the
  name or preferences and makes every open session reload. `DELETE /v1/auth/account` needs the password,
  ends every session (Redis copies too), then deletes the account and all of its rows in one transaction,
  lowering the game counters; the email can register again.

## 12. Preview and other special tokens

| Token | Who gets it | Lifetime | Used for |
|---|---|---|---|
| Build preview token | Admin with `games.preview` | 15 minutes | Private preview of a build on the preview host ([game-pipeline.md](./game-pipeline.md)) |
| Content preview token | Admin with `pages.manage` or `blog.manage` | 15 minutes | Viewing a draft page or post on the website. Subject `{kind}:{itemId}:{adminUserId}`, secret derived from `ENCRYPTION_KEY` (`common/content/content-preview-tokens.ts`); refused once its admin is inactive or lost the permission (P4-BE-07) |
| Submission upload token | Developer who created a submission | 24 hours | Uploading that submission's files |
| Submission email-verify token | Developer, by email | 24 hours, single use | Confirming the submission's email address |
| Submission status token | Developer, by email | 180 days | Reading that submission's status |

The two preview tokens are signed (HMAC-SHA-256) with a dedicated secret per purpose, carry an expiry and the
id they are for, and grant nothing else. The three submission tokens are not signed: they are 256 random
bits stored only as a SHA-256 hash in `submission_tokens` (`apps/api/src/modules/submissions/submission-tokens.ts`,
[BE-0029](./decisions/BE-0029-submission-flow-details.md)). The signed tokens are built with `createTokenSigner({ purpose, secret })` in `common/crypto/signed-token.ts`:
the token is `base64url(payload).base64url(signature)`, the payload is `{ purpose, subject, expiresAt }`, and a
token for another purpose, with a changed payload or past its expiry is refused. The payload can be read by
anyone, so it never holds secrets. Each secret is at least 32 bytes.

## 13. What gets audit-logged

Login success and failure, logout, two-factor turned on, off and reset, password change and reset, session
revocation, admin creation, disabling, role and permission changes. See [security.md](./security.md).
