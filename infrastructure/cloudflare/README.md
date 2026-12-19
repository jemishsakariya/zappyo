# Cloudflare setup

Everything Zappyo needs in the Cloudflare dashboard, written down so it can be set up again from nothing
(P8-PL-05). The reasons are in [`kyp/deployment.md`](../../kyp/deployment.md) section 5. Nothing here is
done by code except the cache purge of the worker's `disable-game-origin` job (section 7).

Production uses the zone `zappyo.games`. Staging lives in the same zone under `staging.zappyo.games` and
runs on the same server, on ports 8080 and 8443 (`kyp/deployment.md` section 2).

Status: **not set up yet.** It waits for the owner's Cloudflare account and the server (P8-PL-02,
P8-PL-03). Tick the checks in section 9 when it is done, and write the date here.

**Plan: free (the owner's choice, 2026-12-19, [decision 0038](../../kyp/decisions/0038-owner-launch-answers.md)
point 3).** Everything below works on the free plan except the edge certificate for the hosts two levels
down (`*.play.zappyo.games`, `*.staging.zappyo.games`, `*.play.staging.zappyo.games`). Until the owner chooses
how those hosts get a certificate (pay for Advanced Certificate Manager, or move them to names the free
certificate covers), hosted games and staging cannot be served through Cloudflare.

## 1. DNS

Every record is **Proxied** (orange cloud). `SERVER_IPV4` and `SERVER_IPV6` are the server's addresses.

| Type | Name | Content |
|---|---|---|
| A | `zappyo.games` | `SERVER_IPV4` |
| A | `www` | `SERVER_IPV4` |
| A | `admin` | `SERVER_IPV4` |
| A | `assets` | `SERVER_IPV4` |
| A | `uploads` | `SERVER_IPV4` |
| A | `*.play` | `SERVER_IPV4` (game hosts `{key}.play…` and preview hosts `preview-{key}.play…`) |
| A | `staging` | `SERVER_IPV4` |
| A | `admin.staging`, `assets.staging`, `uploads.staging` | `SERVER_IPV4` |
| A | `*.play.staging` | `SERVER_IPV4` |

Add the same names as `AAAA` records with `SERVER_IPV6` if the server has IPv6. No other record points at
the server: a grey-cloud (DNS only) record would show its address and skip the firewall.

The mail records (MX, SPF, DKIM, DMARC) belong to the mail setup (Gmail, P8-PL-02), not to this file.

## 2. TLS

| Setting | Where | Value |
|---|---|---|
| SSL/TLS encryption mode | SSL/TLS → Overview | **Full (strict)** |
| Edge certificate | SSL/TLS → Edge Certificates | Universal covers `zappyo.games` and `*.zappyo.games` only. Order an **Advanced Certificate** (Advanced Certificate Manager, paid) for `*.play.zappyo.games`, `staging.zappyo.games`, `*.staging.zappyo.games` and `*.play.staging.zappyo.games` |
| Always Use HTTPS | SSL/TLS → Edge Certificates | On |
| Minimum TLS version | SSL/TLS → Edge Certificates | TLS 1.2 |
| TLS 1.3 | SSL/TLS → Edge Certificates | On |
| HSTS | SSL/TLS → Edge Certificates | Off here: the proxy sends it on every host (`kyp/deployment.md` section 4) |
| Automatic HTTPS Rewrites | SSL/TLS → Edge Certificates | Off (the sites send no `http://` links; rewriting would touch game files) |

**Origin certificates.** SSL/TLS → Origin Server → Create Certificate, key type RSA or ECDSA, 15 years. One
certificate per environment:

- production: `zappyo.games`, `*.zappyo.games`, `*.play.zappyo.games`;
- staging: `staging.zappyo.games`, `*.staging.zappyo.games`, `*.play.staging.zappyo.games`.

Save the certificate as `origin.pem` and the key as `origin.key` in `/etc/zappyo/tls/production/` or
`/etc/zappyo/tls/staging/` on the server. The setup script sets the modes: the key root-only (600), the
certificate readable by all (644), because the worker reads it to warn before it expires (it never sees the
key). The key is shown once: copy it straight to the server, never into a chat, a ticket or the repository.

## 3. Origin Rule for staging

Rules → Origin Rules → Create rule, name `staging to 8443`:

- When: `(http.host eq "staging.zappyo.games") or ends_with(http.host, ".staging.zappyo.games")`
- Then: Destination Port → rewrite to `8443`.

Production stays on 443. Plain HTTP never reaches the server ("Always Use HTTPS" answers it at the edge).

## 4. Cache rules

Rules → Cache Rules, in this order. The order matters: a later rule wins where they overlap. `ZONE` below is
`zappyo.games`; make each rule for production and repeat it with `staging.zappyo.games` (or put both hosts
in one expression with `or`).

| # | Name | When | Then |
|---|---|---|---|
| 1 | `game files` | `ends_with(http.host, ".play.zappyo.games") and not starts_with(http.host, "preview-")` | Eligible for cache. Edge TTL: use the origin's cache headers. Browser TTL: respect origin |
| 2 | `assets` | `http.host eq "assets.zappyo.games"` | Eligible for cache. Edge TTL: use the origin's cache headers, fallback 30 days |
| 3 | `previews bypass` | `ends_with(http.host, ".play.zappyo.games") and starts_with(http.host, "preview-")` | Bypass cache |
| 4 | `admin bypass` | `http.host eq "admin.zappyo.games"` | Bypass cache |
| 5 | `uploads bypass` | `http.host eq "uploads.zappyo.games"` | Bypass cache |
| 6 | `api bypass` | `starts_with(http.request.uri.path, "/api/")` | Bypass cache |
| 7 | `session bypass` | `http.cookie contains "zappyo_session" or http.cookie contains "zappyo_admin"` | Bypass cache |

The main site has no rule of its own: Cloudflare's default respects the headers the website sends, and the
website's HTML is not cached at the edge (`kyp/frontend/performance.md`). Game build files are immutable
(each build has its own URL); a game's HTML page is sent with a 60-second lifetime, so a disabled game's
page leaves the edge within a minute even without the purge in section 7.

Rule 7 matches the two session cookies (`__Host-zappyo_session`, `__Host-zappyo_admin`,
`apps/api/src/common/auth/session-cookie.ts`). If a session cookie is added or renamed, change it here too.

## 5. Compression

Rules → Compression Rules, name `game files as sent`:

- When: `ends_with(http.host, ".play.zappyo.games")` (and the staging host)
- Then: **Disable compression.**

Unity's `.br` and `.gz` files arrive already compressed with `Content-Encoding` set by the proxy; compressing
them again breaks the game. The main site, admin and assets keep the default compression.

Speed → Optimization: Rocket Loader **off**, Auto Minify (if offered) **off** (both change scripts the
Content Security Policy would then refuse), Early Hints off.

## 6. Security

| Setting | Where | Value |
|---|---|---|
| Bot protection | Security → Bots | Bot Fight Mode on, **except** that it must not challenge the API (`/api/*`) or game file requests: if it does, turn it off and rely on the rate limits |
| Rate limiting | Security → WAF → Rate limiting rules | `POST` to paths starting `/api/v1/auth/` or `/api/v1/admin/auth/`, and to `/api/v1/contact` and the report and submission forms: 10 requests per minute per IP, block for 10 minutes (the API has its own limits; this one stops floods before they reach the server). The free plan allows one rule: put these paths in one expression |
| WAF managed rules | Security → WAF | Cloudflare Managed Ruleset on, if the plan has it |
| Turnstile | Turnstile → Add site | Widget for `zappyo.games` and `staging.zappyo.games`; site key and secret key go into the environment files (`TURNSTILE_*`, decision 0029) |
| Admin host (optional) | Zero Trust → Access → Applications | Self-hosted app for `admin.zappyo.games` and `admin.staging.zappyo.games`, allowed emails only. The admin panel keeps its own login and two-factor either way |
| Security level | Security → Settings | Medium |

The server's firewall lets only Cloudflare's addresses reach ports 80 and 443 (the setup script,
`infrastructure/production/setup-server.sh`), and the proxy believes `CF-Connecting-IP` only from those
addresses (`infrastructure/proxy/production/cloudflare-ips.conf`). When Cloudflare publishes new ranges,
refresh that file (`pnpm proxy:cloudflare-ips`), deploy, and run the setup script again for the firewall.

## 7. The purge token for `disable-game-origin`

When an admin disables a game, the worker's `disable-game-origin` job purges that game's host from the edge
cache (`apps/worker/src/common/edge-cache.ts`, purge by hostname, which every plan has).

1. My Profile → API Tokens → Create Token → Custom token.
2. Name `zappyo-worker-purge-production` (and a second one, `…-staging`, for staging).
3. Permissions: **Zone → Cache Purge → Purge**. Nothing else.
4. Zone Resources: Include → Specific zone → `zappyo.games`.
5. Optional: Client IP Address Filtering → the server's addresses.
6. Copy the token once, straight into the environment file on the server:

```bash
CLOUDFLARE_ZONE_ID=<the zone id, from the zone's Overview page: 32 hex characters>
CLOUDFLARE_PURGE_TOKEN=<the token>
```

in `/etc/zappyo/production.env` (and the staging token in `/etc/zappyo/staging.env`), then redeploy or
restart the worker. Both empty means "no CDN": the job logs that there is nothing to purge. One without the
other stops the worker at start.

If Cloudflare refuses the purge (a wrong or expired token), the job fails at once with Cloudflare's error
code in the log and is not retried; the page still leaves the edge within 60 seconds. If Cloudflare does not
answer or is busy, the job is retried.

## 8. Other settings

| Setting | Value |
|---|---|
| Network → WebSockets | On (not used today; harmless) |
| Network → HTTP/2 to origin | On |
| Caching → Configuration → Browser Cache TTL | Respect existing headers |
| Caching → Tiered Cache | On if offered for free |
| Network → Maximum upload size | The plan's limit is at least 100 MB; upload parts are at most 64 MiB |

## 9. Checks after setting it up

Run from any machine (`HOST` is a game that is live, `FILE` one of its build files):

```bash
# 1. A game file is cached: the second request says HIT.
curl -sI "https://HOST.play.zappyo.games/FILE" | grep -i '^cf-cache-status'
curl -sI "https://HOST.play.zappyo.games/FILE" | grep -i '^cf-cache-status'   # HIT

# 2. A pre-compressed file arrives as sent: Content-Encoding br, the right Content-Type, size unchanged.
curl -sI -H 'Accept-Encoding: br, gzip' "https://HOST.play.zappyo.games/Build/game.wasm.br" \
  | grep -i '^content-\(type\|encoding\|length\)'

# 3. The API is never cached: DYNAMIC or BYPASS, never HIT.
curl -sI "https://zappyo.games/api/v1/games?limit=1" | grep -i '^cf-cache-status'

# 4. The admin host and preview hosts bypass the cache.
curl -sI "https://admin.zappyo.games/login" | grep -i '^cf-cache-status'                 # BYPASS or DYNAMIC
curl -sI "https://preview-KEY.play.zappyo.games/?t=TOKEN" | grep -i '^cf-cache-status'  # BYPASS

# 5. The server cannot be reached around Cloudflare (from a machine outside Cloudflare):
curl -sk --max-time 5 --resolve zappyo.games:443:SERVER_IPV4 https://zappyo.games/ || echo "refused (good)"
```

Then disable a test game in the admin panel and check the worker's log says `game host purged from the edge
cache` with its host, and that its page no longer answers from the edge.

The header test and the outside-access checks run against the real hosts as in `kyp/deployment.md`
section 4.
