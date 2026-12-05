import { describe, expect, it } from 'vitest';

import { isNavIconName, NAV_ICONS } from './nav-icons.js';

describe('nav icons', () => {
  it('knows the icons of the default main navigation', () => {
    for (const name of ['home', 'recently-played', 'new-games', 'popular', 'favorites']) {
      expect(isNavIconName(name)).toBe(true);
    }
  });

  it('refuses names outside the list, including inherited object keys', () => {
    expect(isNavIconName('rocket')).toBe(false);
    expect(isNavIconName('toString')).toBe(false);
    expect(isNavIconName('')).toBe(false);
  });

  it('maps every name to a component', () => {
    for (const icon of Object.values(NAV_ICONS)) {
      expect(icon).toBeTruthy();
    }
  });
});
