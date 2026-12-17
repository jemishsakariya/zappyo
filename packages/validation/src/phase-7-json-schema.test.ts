/**
 * Every Phase 7 contract converts to JSON Schema both ways, so the API's route docs keep working (as
 * `phase-6-json-schema.test.ts` does for Phase 6).
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as analyticsDimensions from './analytics/analytics-dimensions.js';
import * as dashboard from './analytics/dashboard.schemas.js';
import * as events from './analytics/events.schemas.js';
import * as reports from './analytics/reports.schemas.js';
import * as audit from './audit/audit.schemas.js';
import * as dateRange from './common/date-range.js';
import * as settings from './settings/settings.schemas.js';
import * as system from './system/system.schemas.js';

const MODULES = {
  analyticsDimensions,
  dashboard,
  events,
  reports,
  audit,
  dateRange,
  settings,
  system,
};

/** Request shapes are only read (`input`); some of them normalise values with a transform. */
const REQUEST_ONLY = /(Body|Query|Params|Path|Headers)Schema$/;

const SCHEMAS = Object.entries(MODULES).flatMap(([moduleName, exports]) =>
  Object.entries(exports)
    .filter((entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType)
    .map(([name, schema]) => ({ name: `${moduleName}.${name}`, schema })),
);

describe('Phase 7 contracts as JSON Schema', () => {
  it('finds the schemas', () => {
    expect(SCHEMAS.length).toBeGreaterThan(80);
  });

  it.each(SCHEMAS)('$name converts for requests and responses', ({ name, schema }) => {
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
    if (!REQUEST_ONLY.test(name)) {
      expect(() => z.toJSONSchema(schema, { io: 'output' })).not.toThrow();
    }
  });
});
