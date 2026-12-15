import { describe, expect, it } from 'vitest';

import { featuredToast, mayFeature } from './featuring';

describe('featuring a game', () => {
  it('is allowed for a published game only', () => {
    expect(mayFeature({ status: 'PUBLISHED' })).toBe(true);
    for (const status of ['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'HIDDEN', 'ARCHIVED'] as const) {
      expect(mayFeature({ status })).toBe(false);
    }
  });

  it('says what changed and when the website follows', () => {
    expect(featuredToast('Car Racing', true)).toBe(
      'Car Racing is featured. The website updates within a few seconds.',
    );
    expect(featuredToast('Car Racing', false)).toBe(
      'Car Racing is no longer featured. The website updates within a few seconds.',
    );
  });
});
