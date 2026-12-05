/**
 * Git commit-msg hook (run by Lefthook): refuses a commit whose message is not a Conventional Commit.
 * Usage: tsx scripts/check-commit-message.ts <path-to-commit-message-file>
 */
import { readFileSync } from 'node:fs';

import { checkCommitMessage } from './src/commit-message.js';

const messageFile = process.argv[2];
if (messageFile === undefined) {
  process.stderr.write('Usage: check-commit-message <commit-message-file>\n');
  process.exit(2);
}

const result = checkCommitMessage(readFileSync(messageFile, 'utf8'));
if (!result.isValid) {
  process.stderr.write(
    `Commit refused: ${result.reason}\nExample: feat(api): add build rollback endpoint\n`,
  );
  process.exit(1);
}
