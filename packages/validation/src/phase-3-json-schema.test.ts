/**
 * The API documents every route from its Zod schemas (`fastify-type-provider-zod`, inputs as `input`,
 * responses as `output`). A schema that cannot become JSON Schema would break the docs, so every Phase 3
 * contract is converted here both ways.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as publicCategory from './categories/public-category.schemas.js';
import * as collections from './collections/collections.schemas.js';
import * as publicCollection from './collections/public-collection.schemas.js';
import * as homepage from './homepage/homepage.schemas.js';
import * as publicHomepage from './homepage/public-homepage.schemas.js';
import * as search from './search/search.schemas.js';
import * as publicTag from './tags/public-tag.schemas.js';

const MODULES = {
  publicCategory,
  collections,
  publicCollection,
  homepage,
  publicHomepage,
  publicTag,
  search,
};

const SCHEMAS = Object.entries(MODULES).flatMap(([moduleName, exports]) =>
  Object.entries(exports)
    .filter((entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType)
    .map(([name, schema]) => ({ name: `${moduleName}.${name}`, schema })),
);

describe('Phase 3 contracts as JSON Schema', () => {
  it('finds the schemas', () => {
    expect(SCHEMAS.length).toBeGreaterThan(10);
  });

  it.each(SCHEMAS)('$name converts for requests and responses', ({ schema }) => {
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
    expect(() => z.toJSONSchema(schema, { io: 'output' })).not.toThrow();
  });
});
