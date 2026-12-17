/**
 * Scans log files for what must never be logged (P8-BE-04): `pnpm logs:scan api.log worker.log`. The
 * environment's own secret values (from the real environment and `.env`) are looked for too; the site's
 * sender address (`EMAIL_FROM`) may appear. Prints each finding masked and exits 1 when there is any.
 */
import { readFileSync } from 'node:fs';

import { readAllEnv } from './src/lib/env.js';
import { scanLog, secretValuesOf, type LogFinding } from './src/log-scan/log-scan.js';

const files = process.argv.slice(2);
if (files.length === 0) {
  process.stderr.write('Usage: pnpm logs:scan <log file>…\n');
  process.exit(2);
}

const environment = readAllEnv();
const senderAddress = /<([^>]+)>/.exec(environment.EMAIL_FROM ?? '')?.[1] ?? environment.EMAIL_FROM;
const options = {
  secretValues: secretValuesOf(environment),
  allowedEmails: senderAddress === undefined ? [] : [senderAddress],
};

function describe(file: string, finding: LogFinding): string {
  return `${file}:${String(finding.line)}  ${finding.rule}  ${finding.excerpt}`;
}

let total = 0;
for (const file of files) {
  const findings = scanLog(readFileSync(file, 'utf8'), options);
  total += findings.length;
  for (const finding of findings) {
    process.stdout.write(`${describe(file, finding)}\n`);
  }
}
process.stdout.write(
  total === 0 ? 'No secrets or personal data found.\n' : `${String(total)} findings.\n`,
);
process.exit(total === 0 ? 0 : 1);
