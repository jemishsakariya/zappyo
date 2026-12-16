/**
 * Every Phase 5 contract converts to JSON Schema both ways, so the API's route docs keep working (as
 * `phase-4-json-schema.test.ts` does for Phase 4).
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as adEnums from './ads/ad-enums.js';
import * as adInventory from './ads/ad-inventory.schemas.js';
import * as adProviders from './ads/ad-providers.schemas.js';
import * as adReports from './ads/ad-reports.schemas.js';
import * as adsSettings from './ads/ads-settings.js';
import * as adsTxt from './ads/ads-txt.js';
import * as publicAds from './ads/public-ads.schemas.js';

const MODULES = { adEnums, adInventory, adProviders, adReports, adsSettings, adsTxt, publicAds };

/** Request shapes are only read (`input`); some of them normalise values with a transform. */
const REQUEST_ONLY = /(Body|Query|Params|Path)Schema$|^adsTxt\.AdsTxtSchema$/;

const SCHEMAS = Object.entries(MODULES).flatMap(([moduleName, exports]) =>
  Object.entries(exports)
    .filter((entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType)
    .map(([name, schema]) => ({ name: `${moduleName}.${name}`, schema })),
);

describe('Phase 5 contracts as JSON Schema', () => {
  it('finds the schemas', () => {
    expect(SCHEMAS.length).toBeGreaterThan(30);
  });

  it.each(SCHEMAS)('$name converts for requests and responses', ({ name, schema }) => {
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
    if (!REQUEST_ONLY.test(name)) {
      expect(() => z.toJSONSchema(schema, { io: 'output' })).not.toThrow();
    }
  });
});
