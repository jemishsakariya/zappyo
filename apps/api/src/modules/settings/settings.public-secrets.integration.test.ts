/**
 * P7-PL-04: the public settings answer (`GET /v1/settings`) never carries a secret. The test lists every
 * key in the answer, at every depth, and fails when one is a field marked secret (`SETTINGS_SECRET_FIELDS`,
 * `AD_PROVIDER_SECRET_FIELDS`), looks like a secret by its name, or is a storage key. Today no settings
 * group has a secret field, so the test is written against the lists: a secret added later is caught.
 * The top-level keys are also listed in full, so a new public field is a choice someone checks here.
 */
import { seedSettings } from '@zappyo/database/seed';
import { AD_PROVIDER_SECRET_FIELDS, SETTINGS_SECRET_FIELDS } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

/** The fields the public settings answer may carry, in the order of `PublicSettingsSchema`. */
const PUBLIC_TOP_LEVEL_KEYS = [
  'siteName',
  'tagline',
  'defaultTheme',
  'accent',
  'branding',
  'maintenance',
  'trustedExternalDomains',
  'registrationOpen',
  'adSources',
  'submissionsOpen',
  'analyticsCollecting',
  'googleAnalyticsMeasurementId',
  'features',
];

/** Names that look like a secret, whatever list they are on. */
const SECRET_LOOKING_NAME = /password|secret|token|api[-_]?key|private|credential|encrypted/i;

/** A storage key (decision 0004) is turned into a URL before it leaves the API, never sent as it is. */
const STORAGE_KEY_NAME = /Key$/;

let testApp: TestApp;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  await database.client.siteSetting.deleteMany();
  await seedSettings(database.client);
  await redis.flush();
});

afterAll(async () => {
  await testApp.close();
});

function keysOf(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => keysOf(item, `${path}[${index}]`));
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = path === '' ? key : `${path}.${key}`;
    return [childPath, ...keysOf(child, childPath)];
  });
}

function lastNameOf(path: string): string {
  return (
    path
      .split('.')
      .at(-1)
      ?.replace(/\[\d+\]$/, '') ?? path
  );
}

const MARKED_SECRET_NAMES = new Set(
  [...Object.values(SETTINGS_SECRET_FIELDS), ...Object.values(AD_PROVIDER_SECRET_FIELDS)]
    .flat()
    .map((name) => name.toLowerCase()),
);

/** The raw answer, read without the public schema so that a field the schema drops is still seen. */
const RawBody = z.object({ data: z.record(z.string(), z.unknown()) });

async function publicSettingsBody(): Promise<z.infer<typeof RawBody>> {
  const response = await testApp.app.inject({ url: '/v1/settings' });
  expect(response.statusCode, response.body).toBe(200);
  return RawBody.parse(response.json());
}

describe('the public settings answer', () => {
  it('carries only the listed fields', async () => {
    const { data } = await publicSettingsBody();
    expect(Object.keys(data)).toEqual(PUBLIC_TOP_LEVEL_KEYS);
  });

  it('carries no key marked secret, no secret-looking key and no storage key', async () => {
    const paths = keysOf(await publicSettingsBody());
    expect(paths.length).toBeGreaterThan(PUBLIC_TOP_LEVEL_KEYS.length);

    const marked = paths.filter((path) => MARKED_SECRET_NAMES.has(lastNameOf(path).toLowerCase()));
    const secretLooking = paths.filter((path) => SECRET_LOOKING_NAME.test(lastNameOf(path)));
    const storageKeys = paths.filter((path) => STORAGE_KEY_NAME.test(lastNameOf(path)));

    expect({ marked, secretLooking, storageKeys }).toEqual({
      marked: [],
      secretLooking: [],
      storageKeys: [],
    });
  });

  it('knows the secret fields that exist today', () => {
    // The ad reporting token is the only secret field (decision 0028 section 6 keeps SMTP in environment
    // variables). A new one is added to these lists, and the test above then looks for it.
    expect(MARKED_SECRET_NAMES).toEqual(new Set(['reportingrefreshtoken']));
  });
});
