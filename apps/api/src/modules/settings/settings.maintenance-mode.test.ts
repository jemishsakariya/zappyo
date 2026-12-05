import { describe, expect, it } from 'vitest';

import { isClosedDuringMaintenance } from './settings.maintenance-mode.js';

describe('isClosedDuringMaintenance', () => {
  it.each([
    ['/v1/games', true],
    ['/v1/games/space-run?ref=home', true],
    ['/v1/search?q=/v1/admin/', true],
    ['/v1/settings', false],
    ['/v1/settings?x=1', false],
    ['/v1/admin/settings', false],
    ['/v1/admin', false],
    ['/v1/administrators', true],
    ['/health/ready', false],
    ['/docs', false],
  ])('%s → %s', (url, isClosed) => {
    expect(isClosedDuringMaintenance(url)).toBe(isClosed);
  });
});
