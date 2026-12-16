/**
 * The API documents every route from its Zod schemas (`fastify-type-provider-zod`, inputs as `input`,
 * responses as `output`). A schema that cannot become JSON Schema would break the docs, so every Phase 4
 * contract is converted here both ways.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import * as blog from './blog/blog.schemas.js';
import * as blogTaxonomy from './blog/blog-taxonomy.schemas.js';
import * as publicBlog from './blog/public-blog.schemas.js';
import * as contentEnums from './content/content-enums.js';
import * as contentPreview from './content/content-preview.schemas.js';
import * as contentRevisions from './content/content-revisions.schemas.js';
import * as contentSchedule from './content/content-schedule.schemas.js';
import * as faqs from './faqs/faqs.schemas.js';
import * as navigation from './navigation/navigation.schemas.js';
import * as pages from './pages/pages.schemas.js';
import * as publicPage from './pages/public-page.schemas.js';
import * as redirects from './seo/redirects.schemas.js';
import * as seoReports from './seo/seo-reports.schemas.js';
import * as seo from './seo/seo.schemas.js';
import * as sitemap from './seo/sitemap.schemas.js';

const MODULES = {
  blog,
  blogTaxonomy,
  publicBlog,
  contentEnums,
  contentPreview,
  contentRevisions,
  contentSchedule,
  faqs,
  navigation,
  pages,
  publicPage,
  redirects,
  seo,
  seoReports,
  sitemap,
};

/** Request shapes are only read (`input`); some of them normalise values with a transform. */
const REQUEST_ONLY = /(Body|Query|Params|Path)Schema$/;

const SCHEMAS = Object.entries(MODULES).flatMap(([moduleName, exports]) =>
  Object.entries(exports)
    .filter((entry): entry is [string, z.ZodType] => entry[1] instanceof z.ZodType)
    .map(([name, schema]) => ({ name: `${moduleName}.${name}`, schema })),
);

describe('Phase 4 contracts as JSON Schema', () => {
  it('finds the schemas', () => {
    expect(SCHEMAS.length).toBeGreaterThan(20);
  });

  it.each(SCHEMAS)('$name converts for requests and responses', ({ name, schema }) => {
    expect(() => z.toJSONSchema(schema, { io: 'input' })).not.toThrow();
    if (!REQUEST_ONLY.test(name)) {
      expect(() => z.toJSONSchema(schema, { io: 'output' })).not.toThrow();
    }
  });
});
