/**
 * `pnpm js:budget`: checks the website's JavaScript against its budget (P8-FE-02, decision FE-0033). For
 * each page of `src/lighthouse/javascript-budget.ts` it reads the HTML, downloads every `<script src>` and
 * gzips it, then compares the shared part and each page's own extra with the budgets. Prints a Markdown
 * table (also added to the GitHub job summary in CI) and fails when anything is over.
 *
 * Needs the website running against the demo catalogue, like `pnpm lighthouse`: `LIGHTHOUSE_BASE_URL`
 * (default http://localhost:3000).
 */
import { appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import {
  budgetReport,
  budgetTable,
  JAVASCRIPT_BUDGET_PAGES,
  scriptSourcesOf,
  type MeasuredPage,
} from './src/lighthouse/javascript-budget.js';
import { readAllEnv } from './src/lib/env.js';

const env = readAllEnv();
const baseUrl = env.LIGHTHOUSE_BASE_URL ?? 'http://localhost:3000';
const jobSummaryFile = env.GITHUB_STEP_SUMMARY;

async function download(url: URL): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url.pathname} answered ${String(response.status)}.`);
  }
  return Buffer.from(await response.arrayBuffer());
}

const gzipBytesOf = new Map<string, number>();
const measured: MeasuredPage[] = [];
for (const page of JAVASCRIPT_BUDGET_PAGES) {
  const html = (await download(new URL(page.path, baseUrl))).toString('utf8');
  const scripts = [];
  for (const source of scriptSourcesOf(html)) {
    let gzipBytes = gzipBytesOf.get(source);
    if (gzipBytes === undefined) {
      gzipBytes = gzipSync(await download(new URL(source, baseUrl))).length;
      gzipBytesOf.set(source, gzipBytes);
    }
    scripts.push({ source, gzipBytes });
  }
  measured.push({ page, scripts });
}

const report = budgetReport(measured);
const summary = [
  '## JavaScript budget (P8-FE-02)',
  '',
  `Measured ${new Date().toISOString().slice(0, 10)} on ${baseUrl}: every \`<script src>\` of the page ` +
    'without `nomodule`, gzipped. Anything over its budget fails the run (decision FE-0033).',
  '',
  budgetTable(report),
  '',
].join('\n');
process.stdout.write(`\n${summary}`);
if (jobSummaryFile !== undefined) {
  appendFileSync(jobSummaryFile, summary);
}
process.exitCode = report.withinBudget ? 0 : 1;
