import { z } from 'zod';

/*
 * Pieces the settings forms share (P6-AD-10, P7-AD-07): a whole number with messages that name the unit and
 * the range, and the lines of a text box.
 */

/** A whole number from `min` to `max`, with messages that name the unit and the range. */
export function wholeNumber(unit: string, min: number, max: number): z.ZodNumber {
  const range = `Use a number from ${min.toLocaleString('en-GB')} to ${max.toLocaleString('en-GB')}.`;
  return z
    .number({ message: `Enter a number of ${unit}.` })
    .int(`Enter a whole number of ${unit}.`)
    .min(min, range)
    .max(max, range);
}

/** The lines of a text box that hold something, trimmed. */
export function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}
