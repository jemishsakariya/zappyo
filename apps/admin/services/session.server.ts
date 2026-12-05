/**
 * Guard layer 2 (kyp/adminpanel/roles-and-permissions.md section 5): the real admin session, read from the
 * API on the server with the request's cookie. Server-only: the cookie never reaches client code.
 */
import 'server-only';

import { AdminCurrentSessionSchema, type AdminCurrentSession } from '@zappyo/validation';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { z } from 'zod';

import { getEnv } from '@/lib/env';
import { REQUEST_PATH_HEADER } from '@/lib/request-path';
import { routes } from '@/lib/routes';
import { adminSessionCookieName } from '@/lib/session-cookie';

const SESSION_CHECK_TIMEOUT_MS = 5_000;

const SessionAnswerSchema = z.object({ data: AdminCurrentSessionSchema });

/** The API could not be asked (down, slow or an unexpected answer): the error screen, not a sign-out. */
export class SessionCheckError extends Error {
  constructor(reason: string) {
    super(`The admin session could not be checked: ${reason}.`);
    this.name = 'SessionCheckError';
  }
}

/** Asks the API who is behind this cookie. `null` when the API says there is no session. */
export async function fetchAdminSession(
  apiInternalUrl: string,
  cookieName: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<AdminCurrentSession | null> {
  let response: Response;
  try {
    response = await fetchImpl(`${apiInternalUrl}/v1/admin/auth/session`, {
      headers: { accept: 'application/json', cookie: `${cookieName}=${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(SESSION_CHECK_TIMEOUT_MS),
    });
  } catch {
    throw new SessionCheckError('the API did not answer');
  }
  if (response.status === 401) {
    return null;
  }
  if (!response.ok) {
    throw new SessionCheckError(`the API answered ${String(response.status)}`);
  }
  const parsed = SessionAnswerSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new SessionCheckError('the answer had an unexpected shape');
  }
  return parsed.data.data;
}

/**
 * The session of this request, or `null` when signed out. Cached for the request, so the layout and the
 * page ask the API once.
 */
export const getAdminSession = cache(async (): Promise<AdminCurrentSession | null> => {
  const env = getEnv();
  const cookieName = adminSessionCookieName(env.adminOrigin);
  const token = (await cookies()).get(cookieName)?.value;
  if (token === undefined || token === '') {
    return null;
  }
  return fetchAdminSession(env.apiInternalUrl, cookieName, token);
});

/** The page this request asked for (set by proxy.ts), to come back to after signing in. */
export async function requestedPath(): Promise<string> {
  return (await headers()).get(REQUEST_PATH_HEADER) ?? routes.dashboard();
}

/**
 * Where an admin in this session state belongs, or `null` when a full session may open the panel. Every
 * admin needs two-factor: a session still waiting for it goes to the matching step.
 */
export function signInStepFor(session: AdminCurrentSession | null, next: string): string | null {
  if (session === null) {
    return routes.login(next);
  }
  switch (session.state) {
    case 'PENDING_TOTP':
      return routes.loginTwoFactor(next);
    case 'PENDING_ENROLMENT':
      return routes.twoFactorSetup(next);
    case 'ACTIVE':
      return null;
  }
}

/** For the panel layout and pages: the full session, or a redirect to the step the admin still needs. */
export async function requireAdminSession(): Promise<AdminCurrentSession> {
  const session = await getAdminSession();
  const step = signInStepFor(session, await requestedPath());
  if (step !== null || session === null) {
    redirect(step ?? routes.login());
  }
  return session;
}
