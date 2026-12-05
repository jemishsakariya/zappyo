/** The commit types allowed by kyp/conventions.md section 12. */
export const COMMIT_TYPES = [
  'feat',
  'fix',
  'docs',
  'refactor',
  'test',
  'chore',
  'perf',
  'build',
  'ci',
] as const;

const MAX_SUMMARY_LENGTH = 100;

// type, optional (scope), optional "!" for a breaking change, then ": summary".
const HEADER_PATTERN = new RegExp(
  `^(${COMMIT_TYPES.join('|')})(\\([a-z0-9][a-z0-9-]*\\))?!?: (\\S.*)$`,
);

// Messages git writes itself are accepted as they are.
const GIT_GENERATED_PREFIXES = ['Merge ', 'Revert "', 'fixup! ', 'squash! '];

/** The result of checking a commit message. */
export type CommitMessageCheck = { isValid: true } | { isValid: false; reason: string };

/** Check that a commit message follows the Conventional Commits format `type(scope): summary`. */
export function checkCommitMessage(message: string): CommitMessageCheck {
  const header = firstMeaningfulLine(message);
  if (header === null) return { isValid: false, reason: 'The commit message is empty.' };
  if (GIT_GENERATED_PREFIXES.some((prefix) => header.startsWith(prefix))) return { isValid: true };

  const match = HEADER_PATTERN.exec(header);
  if (!match) {
    return {
      isValid: false,
      reason: `The first line must look like "type(scope): summary", with a type from: ${COMMIT_TYPES.join(', ')}.`,
    };
  }
  if (header.length > MAX_SUMMARY_LENGTH) {
    return {
      isValid: false,
      reason: `The first line is longer than ${MAX_SUMMARY_LENGTH} characters.`,
    };
  }
  return { isValid: true };
}

/** The first line that is not empty and not a git comment. */
function firstMeaningfulLine(message: string): string | null {
  const line = message.split('\n').find((text) => text.trim() !== '' && !text.startsWith('#'));
  return line === undefined ? null : line.trimEnd();
}
