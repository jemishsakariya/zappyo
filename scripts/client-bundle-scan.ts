/**
 * `pnpm web:bundle-scan`: scans the website's built client files (`apps/web/.next/static`) for secrets,
 * server-only code and source maps (P8-FE-07, `src/client-bundle-scan/client-bundle-scan.ts`). Run it
 * after `next build`, with the environment the build had (the real environment, then `.env`). Fails with
 * the list of findings.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { scanClientBundle, type ClientFile } from './src/client-bundle-scan/client-bundle-scan.js';
import { readAllEnv } from './src/lib/env.js';

const STATIC_FOLDER = path.resolve(import.meta.dirname, '../apps/web/.next/static');
/** Files a browser reads as text; fonts and pictures cannot hold code. */
const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.json', '.map', '.txt', '.html']);

function clientFiles(): ClientFile[] {
  return readdirSync(STATIC_FOLDER, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && TEXT_EXTENSIONS.has(path.extname(entry.name)))
    .map((entry) => {
      const fullPath = path.join(entry.parentPath, entry.name);
      return {
        path: path.relative(STATIC_FOLDER, fullPath),
        text: readFileSync(fullPath, 'utf8'),
      };
    });
}

let files: ClientFile[];
try {
  files = clientFiles();
} catch {
  process.stderr.write(`No website build in ${STATIC_FOLDER}: run the website's build first.\n`);
  process.exit(1);
}
const findings = scanClientBundle(files, readAllEnv());
if (findings.length > 0) {
  process.stderr.write(
    `The client bundle scan found ${String(findings.length)} problem(s):\n${findings.map((finding) => `- ${finding}`).join('\n')}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(
    `Client bundle scan: ${String(files.length)} files, no secret, server-only code or source map.\n`,
  );
}
