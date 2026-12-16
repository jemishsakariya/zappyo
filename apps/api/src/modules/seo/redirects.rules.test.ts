import { describe, expect, it } from 'vitest';

import { finalTargetOf, planRedirect } from './redirects.rules.js';

const targets = (entries: Array<[string, string]>) => new Map(entries);

describe('finalTargetOf', () => {
  it('follows the redirects to the end, and finds loops', () => {
    expect(finalTargetOf(targets([]), '/a')).toBe('/a');
    expect(finalTargetOf(targets([['/a', '/b']]), '/a')).toBe('/b');
    expect(
      finalTargetOf(
        targets([
          ['/a', '/b'],
          ['/b', '/c'],
        ]),
        '/a',
      ),
    ).toBe('/c');
    expect(
      finalTargetOf(
        targets([
          ['/a', '/b'],
          ['/b', '/a'],
        ]),
        '/a',
      ),
    ).toBeNull();
  });
});

describe('planRedirect', () => {
  it('stores a plain redirect as it is', () => {
    expect(planRedirect(targets([]), '/a', '/b')).toEqual({ ok: true, toPath: '/b', repoint: [] });
  });

  it('collapses A→B→C to A→C', () => {
    expect(planRedirect(targets([['/b', '/c']]), '/a', '/b')).toEqual({
      ok: true,
      toPath: '/c',
      repoint: [],
    });
  });

  it('moves redirects that pointed at the new source to its target', () => {
    expect(planRedirect(targets([['/x', '/a']]), '/a', '/b')).toEqual({
      ok: true,
      toPath: '/b',
      repoint: ['/x'],
    });
  });

  it('refuses A→B when B leads back to A', () => {
    expect(planRedirect(targets([['/b', '/a']]), '/a', '/b')).toEqual({
      ok: false,
      reason: 'LOOP',
    });
    expect(
      planRedirect(
        targets([
          ['/b', '/c'],
          ['/c', '/a'],
        ]),
        '/a',
        '/b',
      ),
    ).toEqual({ ok: false, reason: 'LOOP' });
  });

  it('refuses a change that would send a redirect to its own path', () => {
    // X→A exists; A→X would leave X redirecting to itself.
    expect(planRedirect(targets([['/x', '/a']]), '/a', '/x')).toEqual({
      ok: false,
      reason: 'LOOP',
    });
  });

  it('leaves the redirect being edited out of the chain', () => {
    expect(planRedirect(targets([['/a', '/old']]), '/a', '/b')).toEqual({
      ok: true,
      toPath: '/b',
      repoint: [],
    });
  });
});
