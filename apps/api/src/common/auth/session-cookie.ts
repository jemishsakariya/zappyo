/**
 * The session cookies (kyp/backend/auth-and-permissions.md section 4). Over https the name carries the
 * `__Host-` prefix, which makes the browser insist on `Secure`, `Path=/` and no `Domain`. Over plain http
 * (local development only) the prefix and `Secure` are dropped. Only the exact configured name is read:
 * a cookie with our name but without the prefix is ignored.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';

export interface SessionCookie {
  readonly name: string;
  readonly secure: boolean;
}

export function adminSessionCookie(secure: boolean): SessionCookie {
  return { name: secure ? '__Host-zappyo_admin' : 'zappyo_admin', secure };
}

/** The player session cookie, on the public website only (auth-and-permissions.md section 1). */
export function playerSessionCookie(secure: boolean): SessionCookie {
  return { name: secure ? '__Host-zappyo_session' : 'zappyo_session', secure };
}

/** Session tokens are 32 random bytes in base64url: exactly 43 characters. */
const TOKEN_PATTERN = /^[\w-]{43}$/;

export function readSessionToken(request: FastifyRequest, cookie: SessionCookie): string | null {
  const value = request.cookies[cookie.name];
  return value !== undefined && TOKEN_PATTERN.test(value) ? value : null;
}

export function setSessionCookie(
  reply: FastifyReply,
  cookie: SessionCookie,
  token: string,
  maxAgeSeconds: number,
): void {
  reply.setCookie(cookie.name, token, {
    path: '/',
    httpOnly: true,
    secure: cookie.secure,
    sameSite: 'lax',
    maxAge: Math.max(0, Math.floor(maxAgeSeconds)),
  });
}

export function clearSessionCookie(reply: FastifyReply, cookie: SessionCookie): void {
  reply.clearCookie(cookie.name, {
    path: '/',
    httpOnly: true,
    secure: cookie.secure,
    sameSite: 'lax',
  });
}
