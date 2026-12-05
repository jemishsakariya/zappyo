import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { SETUP_STEPS } from './steps.js';

const rootPackage = z
  .object({ scripts: z.record(z.string(), z.string()) })
  .parse(
    JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../../../package.json'), 'utf8')),
  );

const order = SETUP_STEPS.map((step) => step.script);

describe('SETUP_STEPS', () => {
  it('runs only scripts the root package.json has', () => {
    for (const script of order) {
      expect(rootPackage.scripts).toHaveProperty(script);
    }
  });

  it('generates the client before the seed, and migrates before the seed', () => {
    expect(order.indexOf('db:generate')).toBeLessThan(order.indexOf('db:seed'));
    expect(order.indexOf('db:deploy')).toBeLessThan(order.indexOf('db:seed'));
  });

  it('applies migrations without creating new ones', () => {
    expect(order).not.toContain('db:migrate');
  });
});
