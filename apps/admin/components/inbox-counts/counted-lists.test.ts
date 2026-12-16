import { describe, expect, it } from 'vitest';

import { badgeCount, hasCountedList } from './counted-lists';

describe('the counted lists (P6-AD-08)', () => {
  it('counts for an admin who may open a submissions queue or an inbox', () => {
    expect(hasCountedList(['submissions.view'])).toBe(true);
    expect(hasCountedList(['contact.manage'])).toBe(true);
    expect(hasCountedList(['reports.manage'])).toBe(true);
    expect(hasCountedList(['games.view', 'dashboard.view'])).toBe(false);
  });

  it('shows a badge only for a count above zero the admin may see', () => {
    const counts = { submissionsPendingReview: null, contactOpen: 0, gameReportsOpen: 4 };
    expect(badgeCount(counts, 'submissionsPendingReview')).toBeNull();
    expect(badgeCount(counts, 'contactOpen')).toBeNull();
    expect(badgeCount(counts, 'gameReportsOpen')).toBe(4);
    expect(badgeCount(undefined, 'gameReportsOpen')).toBeNull();
  });
});
