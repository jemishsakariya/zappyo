import { describe, expect, it } from 'vitest';

import { groupPlace, scopeHint, scopeLabel } from './faq-scopes';

describe('FAQ scope words', () => {
  it('names each scope and where it shows', () => {
    expect(scopeLabel('GLOBAL')).toBe('Site FAQ');
    expect(scopeLabel('DEVELOPER')).toBe('Developer FAQ');
    expect(scopeHint('GLOBAL')).toContain('/faq');
  });

  it('adds the game or category to the place of an owned group', () => {
    expect(groupPlace({ scope: 'GLOBAL', ownerName: null })).toBe('Site FAQ');
    expect(groupPlace({ scope: 'GAME', ownerName: 'Pixel Racer' })).toBe('Game FAQ · Pixel Racer');
    expect(groupPlace({ scope: 'CATEGORY', ownerName: null })).toBe('Category FAQ · deleted');
  });
});
