import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  GAME_TYPE_OPTIONS,
  SUBMISSIONS_STATE_TEXT,
  SubmissionsFormSchema,
  submissionsStateOf,
  submissionsValuesOf,
} from './submission-settings';

describe('the submissions settings form', () => {
  it('loads and sends every field of the group', () => {
    const values = submissionsValuesOf(SETTINGS_DEFAULTS.submissions);
    expect(SubmissionsFormSchema.parse(values)).toEqual(SETTINGS_DEFAULTS.submissions);
    expect(GAME_TYPE_OPTIONS.find((option) => option.value === 'EXTERNAL_IFRAME')?.label).toBe(
      'External URL',
    );
  });

  it('needs one game type and keeps each number in its range, naming the unit', () => {
    const values = submissionsValuesOf(SETTINGS_DEFAULTS.submissions);
    const messages = (changed: Record<string, unknown>): string[] => {
      const result = SubmissionsFormSchema.safeParse({ ...values, ...changed });
      return result.success ? [] : result.error.issues.map((issue) => issue.message);
    };
    expect(messages({ allowedGameTypes: [] })).toEqual(['Allow at least one game type.']);
    expect(messages({ maxZipSizeMb: 5001 })).toEqual(['Use a number from 1 to 5,000.']);
    expect(messages({ maxScreenshots: 2.5 })).toEqual(['Enter a whole number of screenshots.']);
    expect(messages({ unverifiedExpiryHours: 0 })).toEqual(['Use a number from 1 to 720.']);
    expect(messages({ maxScreenshots: 0 })).toEqual([]);
  });
});

describe('where submissions stand', () => {
  it('opens only with the switch on and the terms page published', () => {
    expect(submissionsStateOf(true, true)).toBe('open');
    expect(submissionsStateOf(true, false)).toBe('no-terms');
    expect(submissionsStateOf(false, true)).toBe('switched-off');
    expect(submissionsStateOf(false, null)).toBe('switched-off');
    expect(submissionsStateOf(true, null)).toBe('unknown-terms');
    expect(SUBMISSIONS_STATE_TEXT['no-terms']).toContain('developer terms page is not published');
  });
});
