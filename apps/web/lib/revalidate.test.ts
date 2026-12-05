// @vitest-environment node
import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';
import { describe, expect, it, vi } from 'vitest';

import { handleRevalidate, secretsMatch } from './revalidate';

const SECRET = 's'.repeat(40);

function revalidateRequest(body: unknown, secret: string | null = SECRET): Request {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (secret !== null) {
    headers.set(REVALIDATE_SECRET_HEADER, secret);
  }
  return new Request('http://web/internal/revalidate', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('secretsMatch', () => {
  it('matches only the same secret', () => {
    expect(secretsMatch(SECRET, SECRET)).toBe(true);
    expect(secretsMatch(`${SECRET}x`, SECRET)).toBe(false);
    expect(secretsMatch('short', SECRET)).toBe(false);
    expect(secretsMatch(null, SECRET)).toBe(false);
  });
});

describe('handleRevalidate', () => {
  it('refreshes each known tag once and lists them', async () => {
    const refreshTag = vi.fn();
    const response = await handleRevalidate(
      revalidateRequest({ tags: ['settings', 'game:car-racing', 'settings'] }),
      { secret: SECRET, refreshTag },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ refreshed: ['settings', 'game:car-racing'] });
    expect(refreshTag.mock.calls).toEqual([['settings'], ['game:car-racing']]);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it.each([
    ['a missing secret', null],
    ['a wrong secret', 'w'.repeat(40)],
  ])('answers 401 for %s and refreshes nothing', async (_name, secret) => {
    const refreshTag = vi.fn();
    const response = await handleRevalidate(revalidateRequest({ tags: ['settings'] }, secret), {
      secret: SECRET,
      refreshTag,
    });
    expect(response.status).toBe(401);
    expect(refreshTag).not.toHaveBeenCalled();
  });

  it('answers 400 for an unknown tag and refreshes nothing', async () => {
    const refreshTag = vi.fn();
    const response = await handleRevalidate(
      revalidateRequest({ tags: ['settings', 'everything'] }),
      {
        secret: SECRET,
        refreshTag,
      },
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { details: { unknownTags: ['everything'] } },
    });
    expect(refreshTag).not.toHaveBeenCalled();
  });

  it.each([
    ['a body that is not JSON', 'not json'],
    ['a body without tags', {}],
    ['an empty list', { tags: [] }],
  ])('answers 400 for %s', async (_name, body) => {
    const response = await handleRevalidate(revalidateRequest(body), {
      secret: SECRET,
      refreshTag: vi.fn(),
    });
    expect(response.status).toBe(400);
  });
});
