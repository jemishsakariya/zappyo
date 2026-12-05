import { describe, expect, it } from 'vitest';

import { can } from './permissions';

const GRANTED = ['games.view', 'games.edit', 'categories.manage'] as const;

describe('can', () => {
  it('checks one permission', () => {
    expect(can(GRANTED, 'games.view')).toBe(true);
    expect(can(GRANTED, 'games.publish')).toBe(false);
    expect(can([], 'games.view')).toBe(false);
  });

  it('checks that all of several are granted', () => {
    expect(can(GRANTED, { allOf: ['games.view', 'games.edit'] })).toBe(true);
    expect(can(GRANTED, { allOf: ['games.view', 'games.publish'] })).toBe(false);
  });

  it('checks that any of several is granted', () => {
    expect(can(GRANTED, { anyOf: ['games.publish', 'categories.manage'] })).toBe(true);
    expect(can(GRANTED, { anyOf: ['games.publish', 'admin-users.manage'] })).toBe(false);
  });
});
