# BE-0039 — The request log keeps no client address or query string; emails are kept out by a scan, not a redaction

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P8-BE-04) |
| **Affects** | `apps/api/src/common/logger/request-log.ts`, `logger.ts`, `scripts/log-scan.ts`, `scripts/src/log-scan/`, [../security.md](../security.md) section 14 |

## Context

P8-BE-04 asked whether the logger must redact email addresses and IP addresses. A local run of eight
end-to-end scenarios with the API and worker logs captured showed that Fastify's own request log wrote the
client's IP address and port (`remoteAddress`, `remotePort`) and the whole URL with its query string on
every request; a query string can carry a secret (a preview link's `?token=`). No code logged an email
address.

## Decision

1. **The request log keeps the method, the path without its query string, and the host** (a pino
   serializer for `req`). The request id on every line already ties a request's lines together.
2. **Email addresses are not redacted by key.** An address can sit under any key (`to`, `email`, a message
   text), so a key list would miss most of them. The code never logs one (backend security section 1), and
   the log scan finds one that slips in.
3. **A log scan, `pnpm logs:scan <file>…`,** looks for passwords, tokens, cookies, authorization headers,
   signed storage URLs, private keys, JWTs, secrets in query strings, the environment's own secret values,
   email addresses (the sender address aside) and client IP addresses (public ones anywhere, and any value
   in a field such as `remoteAddress`). Findings are printed masked; it exits `1` on any.

## Why

- A client address in every request line is personal data kept for as long as the logs are, for no use the
  hashed addresses in the audit log and rate limits do not already cover.
- Dropping the query string is simpler and safer than listing which parameters are secret.
- A scan run over real logs tests what actually reaches them; a redaction list only tests what someone
  thought of.

## Consequences

- Run the scan over the API and worker logs after each release on staging, and after a secret rotation.
- After the change, the scan of the same scenarios found nothing (the server's own start-up address lines
  aside, which the scan skips).
