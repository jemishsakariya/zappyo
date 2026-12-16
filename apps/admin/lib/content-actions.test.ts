import { describe, expect, it } from 'vitest';

import { contentActionLabel, offeredContentActions } from './content-actions';

describe('offeredContentActions', () => {
  it('offers what the API allows from each status', () => {
    expect(offeredContentActions('DRAFT')).toEqual(['publish', 'schedule']);
    expect(offeredContentActions('UNPUBLISHED')).toEqual(['publish', 'schedule']);
    expect(offeredContentActions('SCHEDULED')).toEqual(['publish', 'schedule', 'unpublish']);
    expect(offeredContentActions('PUBLISHED')).toEqual(['unpublish']);
  });
});

describe('contentActionLabel', () => {
  it('names the action for the status', () => {
    expect(contentActionLabel('publish', 'DRAFT')).toBe('Publish');
    expect(contentActionLabel('publish', 'SCHEDULED')).toBe('Publish now');
    expect(contentActionLabel('schedule', 'DRAFT')).toBe('Schedule…');
    expect(contentActionLabel('schedule', 'SCHEDULED')).toBe('Change time…');
    expect(contentActionLabel('unpublish', 'PUBLISHED')).toBe('Unpublish');
  });
});
