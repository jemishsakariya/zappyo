import { describe, expect, it, vi } from 'vitest';

import { sampleSession } from '@/test/sample-session';

import { SessionCheckError, fetchAdminSession, signInStepFor } from './session.server';

vi.mock('server-only', () => ({}));

const SESSION = sampleSession();

function answer(status: number, body: unknown): typeof fetch {
  return vi.fn(() => Promise.resolve(Response.json(body, { status })));
}

describe('fetchAdminSession', () => {
  it('sends only the session cookie to the API and returns the session', async () => {
    const fetchImpl = answer(200, { data: SESSION });
    await expect(
      fetchAdminSession('http://api:4000', 'zappyo_admin', 'tok', fetchImpl),
    ).resolves.toEqual(SESSION);
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api:4000/v1/admin/auth/session',
      expect.objectContaining({
        headers: { accept: 'application/json', cookie: 'zappyo_admin=tok' },
        cache: 'no-store',
      }),
    );
  });

  it('returns null when the API says there is no session', async () => {
    const fetchImpl = answer(401, { error: { code: 'UNAUTHENTICATED' } });
    await expect(fetchAdminSession('http://api', 'c', 't', fetchImpl)).resolves.toBeNull();
  });

  it('throws (instead of signing out) when the API fails or answers strangely', async () => {
    await expect(fetchAdminSession('http://api', 'c', 't', answer(503, {}))).rejects.toBeInstanceOf(
      SessionCheckError,
    );
    await expect(
      fetchAdminSession('http://api', 'c', 't', answer(200, { data: { state: 'ACTIVE' } })),
    ).rejects.toBeInstanceOf(SessionCheckError);
    const down = vi.fn(() => Promise.reject(new TypeError('fetch failed')));
    await expect(fetchAdminSession('http://api', 'c', 't', down)).rejects.toBeInstanceOf(
      SessionCheckError,
    );
  });
});

describe('signInStepFor', () => {
  it('sends each session state to the step it still needs', () => {
    expect(signInStepFor(null, '/games')).toBe('/login?next=%2Fgames');
    expect(signInStepFor({ ...SESSION, state: 'PENDING_TOTP' }, '/games')).toBe(
      '/login/two-factor?next=%2Fgames',
    );
    expect(signInStepFor({ ...SESSION, state: 'PENDING_ENROLMENT' }, '/')).toBe(
      '/two-factor/setup',
    );
    expect(signInStepFor(SESSION, '/games')).toBeNull();
  });
});
