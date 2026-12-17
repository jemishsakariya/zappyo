/**
 * Keeps kyp/runbooks.md honest (P8-BE-13): every job a runbook runs by hand (`run-job <name>`, or
 * `node dist/run-job.js <name>` on the server) must be a repeatable job that `run-job.ts` accepts.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { repeatableJobNamed } from './jobs.js';

const RUNBOOKS = new URL('../../../kyp/runbooks.md', import.meta.url);

/** `run-job compute-trending` or `run-job.js compute-trending`; the placeholder `<name>` is not a name. */
const RUN_JOB = /run-job(?:\.js)? ([a-z][a-z0-9-]*)/g;

function jobNamesInRunbooks(): string[] {
  const text = readFileSync(RUNBOOKS, 'utf8');
  return [...text.matchAll(RUN_JOB)].map(([, name = '']) => name);
}

describe('the jobs kyp/runbooks.md runs by hand', () => {
  it('names jobs at all, so a broken pattern cannot pass by finding none', () => {
    expect(jobNamesInRunbooks().length).toBeGreaterThan(5);
  });

  it('are all repeatable jobs run-job accepts', () => {
    const unknown = jobNamesInRunbooks().filter((name) => repeatableJobNamed(name) === null);
    expect(unknown).toEqual([]);
  });
});
