/**
 * `pnpm lighthouse`: measures the website with Lighthouse CI (P3-PL-03, P8-FE-01), on the phone and the
 * desktop profile (`src/lighthouse/lighthouse-config.ts`), and writes the reports to `lighthouse-report/`
 * with a Markdown summary (also added to the GitHub job summary in CI). Fails when a page's LCP is over
 * 2.5 s, its layout shift over 0.1 or its accessibility score under 95 (decision FE-0033); blocking time
 * and the performance score only warn.
 *
 * Needs the website running against the demo catalogue: `LIGHTHOUSE_BASE_URL` (default
 * http://localhost:3000). Chrome comes from `CHROME_PATH` when set, as Lighthouse CI reads it.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  LIGHTHOUSE_PROFILES,
  lighthouseConfig,
  pageResultOf,
  summaryTable,
  type PageResult,
} from './src/lighthouse/lighthouse-config.js';
import { readAllEnv } from './src/lib/env.js';

const SCRIPTS_FOLDER = import.meta.dirname;
/** The Lighthouse CI command of this package (each profile runs in a folder outside it). */
const LHCI = path.join(SCRIPTS_FOLDER, 'node_modules', '.bin', 'lhci');
const REPORT_FOLDER = path.resolve(SCRIPTS_FOLDER, '..', 'lighthouse-report');
const env = readAllEnv();
const baseUrl = env.LIGHTHOUSE_BASE_URL ?? 'http://localhost:3000';
const jobSummaryFile = env.GITHUB_STEP_SUMMARY;
// Headless, and without Chrome's sandbox: CI runners and containers do not allow it. Only our own website
// is opened.
const chromeFlags = ['--headless=new', '--no-sandbox'];

function lhci(args: readonly string[], cwd: string): number {
  const result = spawnSync(LHCI, args, {
    cwd,
    stdio: 'inherit',
  });
  return result.status ?? 1;
}

/** The middle run of each page, as `lhci upload --target=filesystem` lists it. */
function middleRuns(profile: (typeof LIGHTHOUSE_PROFILES)[number], folder: string): PageResult[] {
  const manifest: unknown = JSON.parse(readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  if (!Array.isArray(manifest)) {
    throw new Error('Lighthouse CI wrote no list of runs.');
  }
  return manifest
    .filter((entry: unknown) => Reflect.get(Object(entry), 'isRepresentativeRun') === true)
    .map((entry: unknown) => {
      const url = String(Reflect.get(Object(entry), 'url'));
      const jsonPath = String(Reflect.get(Object(entry), 'jsonPath'));
      const report: unknown = JSON.parse(readFileSync(jsonPath, 'utf8'));
      return pageResultOf(profile, url, report);
    });
}

rmSync(REPORT_FOLDER, { recursive: true, force: true });
const results: PageResult[] = [];
let failed = false;
for (const profile of LIGHTHOUSE_PROFILES) {
  // Each profile runs in its own folder: Lighthouse CI keeps its runs in `.lighthouseci` there.
  const workFolder = path.join(REPORT_FOLDER, profile);
  mkdirSync(workFolder, { recursive: true });
  const configFile = path.join(workFolder, 'lighthouserc.json');
  writeFileSync(
    configFile,
    JSON.stringify(lighthouseConfig(profile, baseUrl, chromeFlags), null, 2),
  );
  if (lhci(['collect', `--config=${configFile}`], workFolder) !== 0) {
    throw new Error(`Lighthouse could not measure the ${profile} pages.`);
  }
  failed = lhci(['assert', `--config=${configFile}`], workFolder) !== 0 || failed;
  const uploadFolder = path.join(workFolder, 'reports');
  lhci(['upload', '--target=filesystem', `--outputDir=${uploadFolder}`], workFolder);
  results.push(...middleRuns(profile, uploadFolder));
}

const summary = [
  '## Lighthouse (P3-PL-03, P8-FE-02)',
  '',
  `Measured ${new Date().toISOString().slice(0, 10)} on ${baseUrl}, the middle of three runs. ` +
    'The ad slots are filled by the test provider. The median of three runs over LCP 2.5 s or layout ' +
    'shift 0.1, or under 95 for accessibility, fails the run; blocking time and performance only warn ' +
    '(decision FE-0033).',
  '',
  summaryTable(results),
  '',
].join('\n');
writeFileSync(path.join(REPORT_FOLDER, 'summary.md'), summary);
process.stdout.write(`\n${summary}`);
if (jobSummaryFile !== undefined) {
  appendFileSync(jobSummaryFile, summary);
}
process.exitCode = failed ? 1 : 0;
