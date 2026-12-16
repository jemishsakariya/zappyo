/**
 * `ads.txt` (P5-BE-08): the IAB Tech Lab format. Each data line is
 * `domain, account id, DIRECT|RESELLER[, certification authority id]`; a line may also be a comment
 * (`# …`), blank, or a variable (`contact=`, `subdomain=`, `inventorypartnerdomain=`, `ownerdomain=`,
 * `managerdomain=`). Anything after `#` on a line is a comment.
 */
import { z } from 'zod';

/** The longest `ads.txt` we store. */
export const ADS_TXT_MAX_LENGTH = 50_000;

const VARIABLES = new Set([
  'contact',
  'subdomain',
  'inventorypartnerdomain',
  'ownerdomain',
  'managerdomain',
]);

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const ACCOUNT_ID = /^[A-Za-z0-9._-]{1,100}$/;
const AUTHORITY_ID = /^[A-Za-z0-9]{1,100}$/;

export type AdsTxtProblem = { line: number; message: string };

/** The problem of one line, or `null` when the line is fine. */
function problemOf(text: string): string | null {
  const content = text.split('#')[0]?.trim() ?? '';
  if (content === '') {
    return null;
  }
  const variable = /^([A-Za-z]+)\s*=\s*(.*)$/.exec(content);
  if (variable !== null) {
    const name = variable[1]?.toLowerCase() ?? '';
    if (!VARIABLES.has(name)) {
      return `"${variable[1] ?? ''}" is not an ads.txt variable.`;
    }
    return (variable[2] ?? '') === '' ? `The variable ${name} needs a value.` : null;
  }
  const fields = content.split(',').map((field) => field.trim());
  if (fields.length < 3 || fields.length > 4) {
    return 'Use: domain, account id, DIRECT or RESELLER, and an optional authority id.';
  }
  const [domain = '', accountId = '', relationship = '', authorityId] = fields;
  if (!DOMAIN.test(domain)) {
    return `"${domain}" is not a domain name.`;
  }
  if (!ACCOUNT_ID.test(accountId)) {
    return `"${accountId}" is not an account id.`;
  }
  if (!['DIRECT', 'RESELLER'].includes(relationship.toUpperCase())) {
    return 'The third field must be DIRECT or RESELLER.';
  }
  if (authorityId !== undefined && !AUTHORITY_ID.test(authorityId)) {
    return `"${authorityId}" is not a certification authority id.`;
  }
  return null;
}

/** Every line that breaks the format, numbered from 1. */
export function adsTxtProblems(text: string): AdsTxtProblem[] {
  const problems: AdsTxtProblem[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const message = problemOf(line);
    if (message !== null) {
      problems.push({ line: index + 1, message });
    }
  });
  return problems;
}

/** The stored text: line endings as `\n`, no spaces at line ends, one final newline (or empty). */
export function normalizeAdsTxt(text: string): string {
  const lines = text.split(/\r?\n/).map((line) => line.trimEnd());
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`;
}

/** The `ads.txt` line Google asks for, from a publisher id (`ca-pub-…`). */
export function googleAdsTxtLine(publisherId: string): string {
  return `google.com, ${publisherId.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0`;
}

export const AdsTxtSchema = z
  .string()
  .max(ADS_TXT_MAX_LENGTH, 'ads.txt may hold at most 50,000 characters.')
  .transform(normalizeAdsTxt)
  .superRefine((text, context) => {
    for (const problem of adsTxtProblems(text)) {
      context.addIssue({
        code: 'custom',
        message: `Line ${String(problem.line)}: ${problem.message}`,
      });
    }
  });

/** `GET /v1/admin/ads/ads-txt`. `suggestedLines` come from the enabled Google providers. */
export const AdminAdsTxtSchema = z.object({
  content: z.string(),
  suggestedLines: z.array(z.string()),
  updatedAt: z.iso.datetime().nullable(),
});

/** `PUT /v1/admin/ads/ads-txt`. `updatedAt` is the `ads` settings group's, as loaded. */
export const SaveAdsTxtBodySchema = z.strictObject({
  content: AdsTxtSchema,
  updatedAt: z.iso.datetime().nullable(),
});

export type AdminAdsTxt = z.infer<typeof AdminAdsTxtSchema>;
export type SaveAdsTxtBody = z.infer<typeof SaveAdsTxtBodySchema>;
