import { describe, expect, it } from 'vitest';

import { NAV_ICONS } from '@zappyo/ui';
import { NAVIGATION_ICON_NAMES } from '@zappyo/validation';

describe('navigation icon names', () => {
  it('the API’s list of icon names matches the icons the website can draw', () => {
    expect([...NAVIGATION_ICON_NAMES].sort()).toEqual(Object.keys(NAV_ICONS).sort());
  });
});
