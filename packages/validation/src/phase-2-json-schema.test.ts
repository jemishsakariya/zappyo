/**
 * The API documents every route from its Zod schemas (`fastify-type-provider-zod`, inputs as `input`,
 * responses as `output`). A schema that cannot become JSON Schema would break the docs, so every Phase 2
 * contract is converted here both ways.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as dashboard from './analytics/dashboard.schemas.js';
import * as categories from './categories/categories.schemas.js';
import * as builds from './game-builds/game-builds.schemas.js';
import * as gameEnums from './games/game-enums.js';
import * as games from './games/games.schemas.js';
import * as publicGame from './games/public-game.schemas.js';
import * as runtimeConfig from './games/runtime-config.schemas.js';
import * as media from './media/media.schemas.js';
import * as tags from './tags/tags.schemas.js';
import * as uploads from './uploads/uploads.schemas.js';

const MODULES = {
  dashboard,
  categories,
  builds,
  gameEnums,
  games,
  publicGame,
  runtimeConfig,
  media,
  tags,
  uploads,
};

const SCHEMAS = Object.entries(MODULES).flatMap(([moduleName, exports]) =>
  Object.entries(exports)
    .filter((entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType)
    .map(([name, schema]) => ({ name: `${moduleName}.${name}`, schema })),
);

describe('Phase 2 contracts as JSON Schema', () => {
  it('finds the schemas', () => {
    expect(SCHEMAS.length).toBeGreaterThan(50);
  });

  it.each(SCHEMAS)('$name converts for requests and responses', ({ schema }) => {
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
    expect(() => z.toJSONSchema(schema, { io: 'output' })).not.toThrow();
  });
});
