/**
 * P5-BE-02 and P5-BE-07: no provider secret ever leaves the API. Every secret field of every provider is set
 * to a value a test can recognise, everything is switched on, and then every public route and every admin
 * ads read route is read: the value appears in none of them, nor in the audit log.
 */
import { randomBytes } from 'node:crypto';

import {
  AD_PROVIDER_SECRET_FIELDS,
  AdminAdProviderSchema,
  AdminAdsTxtSchema,
  googleAdsTxtLine,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const PUBLISHER = 'ca-pub-1234567890123456';
/** Every secret value starts with this, so one search finds any of them. */
const MARK = `zappyo-secret-${randomBytes(6).toString('hex')}`;

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
});

function send(method: 'GET' | 'PATCH' | 'PUT', url: string, payload?: object) {
  return testApp.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: method === 'GET' ? {} : admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function ok(response: Promise<Awaited<ReturnType<typeof send>>>) {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(200);
  return answer;
}

const PUBLIC_ROUTES = ['/v1/ads/config', '/v1/ads/ads-txt', '/v1/settings'];
const ADMIN_READ_ROUTES = [
  '/v1/admin/ads/overview',
  '/v1/admin/ads/status',
  '/v1/admin/ads/settings',
  '/v1/admin/ads/consent',
  '/v1/admin/ads/ads-txt',
  '/v1/admin/ads/providers',
  '/v1/admin/ads/placements',
  '/v1/admin/ads/units',
  '/v1/admin/ads/campaigns',
  '/v1/admin/ads/reports?from=2026-12-01&to=2026-12-15',
  '/v1/admin/settings',
  '/v1/admin/settings/ads',
  '/v1/admin/settings/consent',
];

describe('provider secrets', () => {
  it('never appear in a public answer, an admin answer or the audit log', async () => {
    const providers = z
      .object({ data: z.array(AdminAdProviderSchema) })
      .parse((await ok(send('GET', '/v1/admin/ads/providers'))).json()).data;
    const secretValues: string[] = [];
    for (const provider of providers) {
      const secrets = Object.fromEntries(
        AD_PROVIDER_SECRET_FIELDS[provider.key].map((name) => [name, `${MARK}-${name}`]),
      );
      secretValues.push(...Object.values(secrets));
      const publicConfig = provider.key === 'internal_promo' ? {} : { publisherId: PUBLISHER };
      const saved = AdminAdProviderSchema.parse(
        z.object({ data: z.unknown() }).parse(
          (
            await ok(
              send('PATCH', `/v1/admin/ads/providers/${provider.id}`, {
                isEnabled: true,
                publicConfig,
                ...(Object.keys(secrets).length === 0 ? {} : { secrets }),
                updatedAt: provider.updatedAt,
              }),
            )
          ).json(),
        ).data,
      );
      for (const name of AD_PROVIDER_SECRET_FIELDS[provider.key]) {
        expect(saved.secrets[name]).toEqual({ isSet: true });
      }
    }
    // The test only proves something if at least one secret field exists.
    expect(secretValues.length).toBeGreaterThan(0);

    // Something in every public answer: an ads.txt, placements on, test mode on.
    const adsTxt = AdminAdsTxtSchema.parse(
      z.object({ data: z.unknown() }).parse((await ok(send('GET', '/v1/admin/ads/ads-txt'))).json())
        .data,
    );
    await ok(
      send('PUT', '/v1/admin/ads/ads-txt', {
        content: googleAdsTxtLine(PUBLISHER),
        updatedAt: adsTxt.updatedAt,
      }),
    );
    await database.client.adPlacement.updateMany({ data: { isEnabled: true } });

    for (const url of PUBLIC_ROUTES) {
      const response = await testApp.app.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(200);
      expect(response.body, url).not.toContain(MARK);
    }
    for (const url of ADMIN_READ_ROUTES) {
      const response = await send('GET', url);
      expect(response.statusCode, url).toBe(200);
      expect(response.body, url).not.toContain(MARK);
    }
    const audit = await database.client.auditLog.findMany({
      where: { action: { startsWith: 'ads.' } },
      select: { summary: true, details: true },
    });
    expect(audit.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit)).not.toContain(MARK);
    const stored = await database.client.adProvider.findMany({
      select: { publicConfig: true, secretConfigEncrypted: true },
    });
    expect(JSON.stringify(stored)).not.toContain(MARK);
  });
});
