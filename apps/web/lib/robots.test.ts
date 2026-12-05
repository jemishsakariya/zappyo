import { describe, expect, it } from 'vitest';

import { robotsFor } from './robots';

describe('robotsFor', () => {
  it("keeps the page's wish in production", () => {
    expect(robotsFor({ index: false, follow: true }, true)).toEqual({ index: false, follow: true });
    expect(robotsFor({ index: true, follow: true }, true)).toEqual({ index: true, follow: true });
  });

  it('answers noindex, nofollow everywhere else, whatever the page asks for', () => {
    expect(robotsFor({ index: true, follow: true }, false)).toEqual({
      index: false,
      follow: false,
    });
    expect(robotsFor({ index: false, follow: true }, false)).toEqual({
      index: false,
      follow: false,
    });
  });
});
