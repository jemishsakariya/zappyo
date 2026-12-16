import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  ContactFormSchema,
  contactValuesOf,
  inquiryTypesText,
  keyFromLabel,
  keyOfRow,
  type InquiryTypeRow,
} from './contact-settings';

function row(label: string, key = '', isSaved = false): InquiryTypeRow {
  return { rowId: `row-${label}-${key}`, label, key, isSaved };
}

function issuesOf(rows: InquiryTypeRow[]): Array<{ path: string; message: string }> {
  const result = ContactFormSchema.safeParse({ inquiryTypes: rows });
  return result.success
    ? []
    : result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
}

describe('the inquiry type keys', () => {
  it('makes a key from a label', () => {
    expect(keyFromLabel('Bug reports')).toBe('BUG_REPORTS');
    expect(keyFromLabel('  Café & press!  ')).toBe('CAFE_PRESS');
    expect(keyFromLabel('3D games')).toBe('TYPE_3D_GAMES');
    expect(keyFromLabel('x'.repeat(50))).toHaveLength(40);
  });

  it('keeps a written key, in capitals, or makes one from the label', () => {
    expect(keyOfRow({ label: 'Press', key: ' media ' })).toBe('MEDIA');
    expect(keyOfRow({ label: 'Press', key: '' })).toBe('PRESS');
  });
});

describe('the contact form settings form', () => {
  it('loads the saved types as rows whose keys are kept', () => {
    const values = contactValuesOf(SETTINGS_DEFAULTS.contact);
    expect(values.inquiryTypes.map((each) => [each.key, each.label, each.isSaved])).toEqual(
      SETTINGS_DEFAULTS.contact.inquiryTypes.map((type) => [type.key, type.label, true]),
    );
    expect(new Set(values.inquiryTypes.map((each) => each.rowId)).size).toBe(
      values.inquiryTypes.length,
    );
  });

  it('sends the rows in their order as the list the API takes', () => {
    const parsed = ContactFormSchema.parse({
      inquiryTypes: [row(' Advertising ', 'ADVERTISING', true), row('Bug reports')],
    });
    expect(parsed.inquiryTypes).toEqual([
      { key: 'ADVERTISING', label: 'Advertising' },
      { key: 'BUG_REPORTS', label: 'Bug reports' },
    ]);
  });

  it('refuses a key used twice, on the second row’s key', () => {
    expect(issuesOf([row('General', 'GENERAL', true), row('General')])).toEqual([
      {
        path: 'inquiryTypes.1.key',
        message: 'The key GENERAL is used twice. Each key may appear once.',
      },
    ]);
    expect(issuesOf([row('Press', 'press'), row('Media', 'PRESS')])).toHaveLength(1);
  });

  it('refuses an empty label, a long label and a malformed key, each on its own box', () => {
    expect(issuesOf([row('', 'GENERAL')])).toEqual([
      { path: 'inquiryTypes.0.label', message: 'Enter a label.' },
    ]);
    expect(issuesOf([row('x'.repeat(61))])[0]?.path).toBe('inquiryTypes.0.label');
    expect(issuesOf([row('Press', 'PRESS-KIT')])).toEqual([
      {
        path: 'inquiryTypes.0.key',
        message: 'Start with a capital letter; use capital letters, digits and _ (at most 40).',
      },
    ]);
  });

  it('keeps at least one type and at most 20', () => {
    expect(issuesOf([])).toEqual([
      { path: 'inquiryTypes', message: 'Keep at least one inquiry type.' },
    ]);
    const many = Array.from({ length: 21 }, (_, index) => row(`Type ${String(index)}`));
    expect(issuesOf(many)).toEqual([
      { path: 'inquiryTypes', message: 'Use at most 20 inquiry types.' },
    ]);
  });

  it('writes the types for the stale-update dialog by their labels', () => {
    expect(inquiryTypesText('inquiryTypes', [row('General'), row(' Press ')])).toBe(
      'General, Press',
    );
    expect(inquiryTypesText('other', [row('General')])).toBeUndefined();
  });
});
