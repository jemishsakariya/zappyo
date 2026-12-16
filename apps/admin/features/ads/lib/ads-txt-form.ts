import {
  ADS_TXT_MAX_LENGTH,
  adsTxtProblems,
  normalizeAdsTxt,
  type AdminAdsTxt,
  type SaveAdsTxtBody,
} from '@zappyo/validation';
import { z } from 'zod';

/**
 * The ads.txt editor (P5-AD-08). Each broken line is listed under the box as it is typed; the field
 * itself carries one message so the save stops until they are fixed.
 */
export const AdsTxtFormSchema = z.object({
  content: z
    .string()
    .max(ADS_TXT_MAX_LENGTH, 'ads.txt may hold at most 50,000 characters.')
    .superRefine((text, context) => {
      const count = adsTxtProblems(text).length;
      if (count > 0) {
        context.addIssue({
          code: 'custom',
          message:
            count === 1
              ? 'Fix the line listed below first.'
              : `Fix the ${String(count)} lines listed below first.`,
        });
      }
    }),
});

export type AdsTxtValues = z.input<typeof AdsTxtFormSchema>;

export function adsTxtValuesOf(loaded: AdminAdsTxt): AdsTxtValues {
  return { content: loaded.content };
}

export function adsTxtBodyOf(values: AdsTxtValues, current: AdminAdsTxt): SaveAdsTxtBody {
  return { content: normalizeAdsTxt(values.content), updatedAt: current.updatedAt };
}

/** Whether the text holds no line a provider could read (only blanks and comments count as empty too). */
export function isEmptyAdsTxt(text: string): boolean {
  return text.split(/\r?\n/).every((line) => (line.split('#')[0] ?? '').trim() === '');
}

/** The same line, compared without case and spaces around the commas. */
function lineKey(line: string): string {
  return (line.split('#')[0] ?? '')
    .split(',')
    .map((field) => field.trim().toLowerCase())
    .join(',');
}

/** The suggested lines the text does not hold yet. */
export function missingLines(text: string, suggested: readonly string[]): string[] {
  const present = new Set(text.split(/\r?\n/).map(lineKey));
  return suggested.filter((line) => !present.has(lineKey(line)));
}

/** The text with a line added at the end, on its own line. */
export function withLine(text: string, line: string): string {
  if (text.trim() === '') {
    return `${line}\n`;
  }
  return text.endsWith('\n') ? `${text}${line}\n` : `${text}\n${line}\n`;
}
