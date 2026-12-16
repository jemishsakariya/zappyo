import { describe, expect, it } from 'vitest';

import { CreateSubmissionBodySchema } from '@zappyo/validation';

import {
  EMPTY_SUBMISSION_FORM,
  splitCategories,
  submissionBody,
  SubmissionFormSchema,
  type SubmissionFormInput,
} from './submission-form-schema';

const FILLED: SubmissionFormInput = {
  ...EMPTY_SUBMISSION_FORM,
  developerName: 'Tiny Studio',
  contactName: 'Ada',
  email: 'ada@example.test',
  gameTitle: 'Rocket Run',
  description: 'A rocket game with twenty levels of dodging.',
  gameType: 'PHASER',
  proposedCategories: 'Arcade, Space ,,',
  supportedDevices: ['DESKTOP', 'PHONE'],
  hasDistributionRights: true,
  acceptedTerms: true,
};

/** The message of each field with a problem. */
function problems(input: SubmissionFormInput): Record<string, string> {
  const result = SubmissionFormSchema.safeParse(input);
  if (result.success) {
    return {};
  }
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('splitCategories', () => {
  it('splits on commas and drops empty names', () => {
    expect(splitCategories(' Puzzle, Arcade ,, Racing ')).toEqual(['Puzzle', 'Arcade', 'Racing']);
    expect(splitCategories('')).toEqual([]);
  });
});

describe('SubmissionFormSchema', () => {
  it('turns a filled form into a body the shared contract accepts', () => {
    const values = SubmissionFormSchema.parse(FILLED);
    expect(values.proposedCategories).toEqual(['Arcade', 'Space']);
    const body = submissionBody(values, 'developer-terms@r2', 'XXXX.DUMMY.TOKEN.XXXX');
    expect(CreateSubmissionBodySchema.safeParse(body).success).toBe(true);
    expect(body.termsVersion).toBe('developer-terms@r2');
  });

  it('explains every required field of an empty form', () => {
    expect(problems(EMPTY_SUBMISSION_FORM)).toMatchObject({
      developerName: 'Enter your name or your studio’s name.',
      contactName: 'Enter a contact name.',
      gameTitle: 'Enter the game’s title.',
      description: 'Describe the game in at least 20 characters.',
      gameType: 'Choose the game’s type.',
      supportedDevices: 'Choose at least one device.',
      hasDistributionRights: 'Confirm that you have the right to distribute this game.',
      acceptedTerms: 'Agree to the developer terms.',
    });
    expect(problems(EMPTY_SUBMISSION_FORM)).toHaveProperty('email');
  });

  it('refuses an address that is not https and too many categories', () => {
    expect(
      problems({ ...FILLED, website: 'http://tiny.example', proposedCategories: 'a,b,c,d,e,f' }),
    ).toMatchObject({ proposedCategories: 'Choose at most 5 categories.' });
    expect(problems({ ...FILLED, website: 'http://tiny.example' })).toHaveProperty('website');
  });

  it('asks for the game’s address when it runs on the developer’s own site', () => {
    expect(problems({ ...FILLED, gameType: 'EXTERNAL_IFRAME' })).toEqual({
      externalUrl: 'Enter the address where the game runs.',
    });
    expect(
      problems({
        ...FILLED,
        gameType: 'EXTERNAL_IFRAME',
        externalUrl: 'https://tiny.example/play',
      }),
    ).toEqual({});
  });
});
