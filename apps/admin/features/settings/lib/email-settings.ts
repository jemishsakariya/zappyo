import { EmailSchema, EmailSettingsSchema, type EmailSettings } from '@zappyo/validation';
import { z } from 'zod';

/*
 * The Email settings screen (P6-AD-10, settings group `email`; decision 0028 section 6): the sender name, the
 * Reply-To address and who gets the staff emails. The sending address itself is set on the server.
 */

export const EmailSettingsGroupSchema = z.object({
  values: EmailSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type EmailSettingsGroup = z.infer<typeof EmailSettingsGroupSchema>;

/** The most staff addresses the group takes (`EmailSettingsSchema`). */
export const MAX_STAFF_ADDRESSES = 10;

/** The lines of a text box that hold something, trimmed. */
function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/**
 * Staff addresses, one per line: each line is checked on its own, so the message says which one is wrong.
 * The value becomes the list the API takes, lowercased.
 */
export const AddressLinesSchema = z
  .string()
  .superRefine((text, context) => {
    const lines = linesOf(text);
    if (lines.length > MAX_STAFF_ADDRESSES) {
      context.addIssue({
        code: 'custom',
        message: `Use at most ${String(MAX_STAFF_ADDRESSES)} addresses.`,
      });
      return;
    }
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      const address = EmailSchema.safeParse(line);
      if (!address.success) {
        context.addIssue({
          code: 'custom',
          message: `Line ${String(index + 1)}: use an email address such as team@example.com.`,
        });
      } else if (seen.has(address.data)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${String(index + 1)}: ${address.data} is there twice.`,
        });
      } else {
        seen.add(address.data);
      }
    });
  })
  .transform((text) => linesOf(text).map((line) => line.toLowerCase()));

export const EmailFormSchema = z.object({
  senderName: z
    .string()
    .trim()
    .min(1, 'Enter the sender name.')
    .max(60, 'Use at most 60 characters.'),
  /** Empty: no Reply-To, replies go to the sending address. */
  replyToAddress: z
    .string()
    .trim()
    .pipe(z.union([z.literal(''), EmailSchema])),
  staffNotificationAddresses: AddressLinesSchema,
});
export type EmailValues = z.input<typeof EmailFormSchema>;

export function emailValuesOf(settings: EmailSettings): EmailValues {
  return {
    senderName: settings.senderName,
    replyToAddress: settings.replyToAddress,
    staffNotificationAddresses: settings.staffNotificationAddresses.join('\n'),
  };
}

/** The test email's address box: empty sends to the admin's own address. */
export const TestEmailFormSchema = z.object({
  to: z
    .string()
    .trim()
    .pipe(z.union([z.literal(''), EmailSchema])),
});
export type TestEmailValues = z.input<typeof TestEmailFormSchema>;
