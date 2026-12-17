/**
 * `pnpm kyp:check-links`: every relative link in kyp's Markdown files leads to a file or folder of the
 * repository, and every `#section` to a heading (decision 0031 section 3, `src/kyp-links/kyp-links.ts`).
 * Fails with the list of broken links. `kyp/reference/` holds the owner's original inputs, which are kept
 * as given, so it is read only as a target.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { findBrokenLinks, type MarkdownFile } from './src/kyp-links/kyp-links.js';

const REPOSITORY = path.resolve(import.meta.dirname, '..');
const KYP = path.join(REPOSITORY, 'kyp');
const OWNER_INPUTS = 'kyp/reference/';

function repositoryPath(fullPath: string): string {
  return path.relative(REPOSITORY, fullPath).split(path.sep).join('/');
}

const allFiles: MarkdownFile[] = readdirSync(KYP, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
  .map((entry) => {
    const fullPath = path.join(entry.parentPath, entry.name);
    return { path: repositoryPath(fullPath), text: readFileSync(fullPath, 'utf8') };
  })
  .sort((first, second) => first.path.localeCompare(second.path));

const broken = findBrokenLinks(allFiles, {
  exists: (target) => existsSync(path.join(REPOSITORY, target)),
}).filter((link) => !link.file.startsWith(OWNER_INPUTS));

const checked = allFiles.filter((file) => !file.path.startsWith(OWNER_INPUTS)).length;
if (broken.length > 0) {
  process.stderr.write(
    `${String(broken.length)} broken link(s) in kyp:\n${broken
      .map((link) => `- ${link.file}:${String(link.line)} ${link.target}: ${link.reason}`)
      .join('\n')}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`kyp link check: ${String(checked)} files, every link leads somewhere.\n`);
}
