/**
 * Every Phase 6 contract converts to JSON Schema both ways, so the API's route docs keep working (as
 * `phase-5-json-schema.test.ts` does for Phase 5).
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as idempotency from './common/idempotency.js';
import * as contact from './contact/contact.schemas.js';
import * as developers from './developers/developers.schemas.js';
import * as gameReports from './game-reports/game-reports.schemas.js';
import * as inbox from './inbox/inbox.schemas.js';
import * as adminSubmissions from './submissions/admin-submissions.schemas.js';
import * as submissionEnums from './submissions/submission-enums.js';
import * as submissions from './submissions/submissions.schemas.js';

const MODULES = {
  idempotency,
  contact,
  developers,
  gameReports,
  inbox,
  adminSubmissions,
  submissionEnums,
  submissions,
};

/** Request shapes are only read (`input`); some of them normalise values with a transform. */
const REQUEST_ONLY = /(Body|Query|Params|Path|Headers)Schema$/;

const SCHEMAS = Object.entries(MODULES).flatMap(([moduleName, exports]) =>
  Object.entries(exports)
    .filter((entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType)
    .map(([name, schema]) => ({ name: `${moduleName}.${name}`, schema })),
);

describe('Phase 6 contracts as JSON Schema', () => {
  it('finds the schemas', () => {
    expect(SCHEMAS.length).toBeGreaterThan(50);
  });

  it.each(SCHEMAS)('$name converts for requests and responses', ({ name, schema }) => {
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
    if (!REQUEST_ONLY.test(name)) {
      expect(() => z.toJSONSchema(schema, { io: 'output' })).not.toThrow();
    }
  });
});
