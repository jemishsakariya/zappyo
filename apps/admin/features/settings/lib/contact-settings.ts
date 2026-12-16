import {
  CONTACT_INQUIRY_KEY_PATTERN,
  ContactSettingsSchema,
  type ContactInquiryType,
  type ContactSettings,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The Contact form settings screen (P6-AD-10, settings group `contact`): the inquiry types the website's
 * contact form lists, in its order. A message keeps its type's key: a renamed type shows its new label on
 * older messages too, and a removed type shows its key. So the key of a saved type is not edited; a new type
 * gets a key once, made from its label unless the admin writes one.
 */

export const ContactSettingsGroupSchema = z.object({
  values: ContactSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type ContactSettingsGroup = z.infer<typeof ContactSettingsGroupSchema>;

/** The most inquiry types the group takes (`ContactSettingsSchema`). */
export const MAX_INQUIRY_TYPES = 20;

/** One row of the editor. `isSaved`: the key came from the saved settings and stays as it is. */
export type InquiryTypeRow = { rowId: string; key: string; label: string; isSaved: boolean };

let lastRowId = 0;

/** A new row id, unique in this page. */
export function newInquiryRowId(): string {
  lastRowId += 1;
  return `inquiry-${String(lastRowId)}`;
}

/** "Bug reports" → "BUG_REPORTS": a key made from a label, at most 40 characters. */
export function keyFromLabel(label: string): string {
  const key = label
    .normalize('NFKD')
    .replaceAll(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replaceAll(/[^A-Z0-9]+/g, '_')
    .replaceAll(/^_+|_+$/g, '')
    .slice(0, 40)
    .replace(/_+$/, '');
  return /^[A-Z]/.test(key) ? key : `TYPE_${key}`.slice(0, 40).replace(/_+$/, '');
}

/** The key a row saves with: the one written, in capitals, or one made from the label. */
export function keyOfRow(row: Pick<InquiryTypeRow, 'key' | 'label'>): string {
  const written = row.key.trim().toUpperCase();
  return written === '' ? keyFromLabel(row.label) : written;
}

const RowSchema = z.object({
  rowId: z.string(),
  key: z.string(),
  label: z.string(),
  isSaved: z.boolean(),
});

/**
 * The rows. Each label is required; each key must be well formed and used once, and the message lands on
 * the row's own box. The value becomes the list the API takes.
 */
export const InquiryRowsSchema = z
  .array(RowSchema)
  .superRefine((rows, context) => {
    if (rows.length === 0) {
      context.addIssue({ code: 'custom', message: 'Keep at least one inquiry type.' });
      return;
    }
    if (rows.length > MAX_INQUIRY_TYPES) {
      context.addIssue({
        code: 'custom',
        message: `Use at most ${String(MAX_INQUIRY_TYPES)} inquiry types.`,
      });
      return;
    }
    const seen = new Set<string>();
    rows.forEach((row, index) => {
      const label = row.label.trim();
      if (label === '') {
        context.addIssue({ code: 'custom', path: [index, 'label'], message: 'Enter a label.' });
      } else if (label.length > 60) {
        context.addIssue({
          code: 'custom',
          path: [index, 'label'],
          message: 'Use at most 60 characters.',
        });
      }
      const key = keyOfRow(row);
      if (label === '' && row.key.trim() === '') {
        return;
      }
      if (!CONTACT_INQUIRY_KEY_PATTERN.test(key)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: 'Start with a capital letter; use capital letters, digits and _ (at most 40).',
        });
      } else if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: `The key ${key} is used twice. Each key may appear once.`,
        });
      } else {
        seen.add(key);
      }
    });
  })
  .transform((rows): ContactInquiryType[] =>
    rows.map((row) => ({ key: keyOfRow(row), label: row.label.trim() })),
  );

export const ContactFormSchema = z.object({ inquiryTypes: InquiryRowsSchema });
export type ContactValues = z.input<typeof ContactFormSchema>;

export function contactValuesOf(settings: ContactSettings): ContactValues {
  return {
    inquiryTypes: settings.inquiryTypes.map((type) => ({
      rowId: newInquiryRowId(),
      key: type.key,
      label: type.label,
      isSaved: true,
    })),
  };
}

const LabelsSchema = z.array(z.object({ label: z.string() }));

/** The inquiry types as the stale-update dialog lists a change: "General question, Advertising". */
export function inquiryTypesText(name: string, value: unknown): string | undefined {
  const rows = LabelsSchema.safeParse(value);
  if (name !== 'inquiryTypes' || !rows.success) {
    return undefined;
  }
  return rows.data.map((row) => row.label.trim()).join(', ');
}
