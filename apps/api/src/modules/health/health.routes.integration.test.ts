import { createDatabaseClient } from '@zappyo/database';
import { ReadinessSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { buildTestApp } from '#test/helpers/build-test-app.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();

describe('health routes', () => {
  it('live answers 200', async () => {
    const testApp = await buildTestApp({ database: database.client });

    const response = await testApp.app.inject({ url: '/health/live' });

    expect(response.statusCode).toBe(200);
    await testApp.close();
  });

  it('ready answers 200 when the database answers', async () => {
    const testApp = await buildTestApp({ database: database.client });

    const response = await testApp.app.inject({ url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(ReadinessSchema.parse(response.json())).toEqual({
      status: 'ok',
      dependencies: { database: 'ok' },
    });
    await testApp.close();
  });

  it('ready answers 503 and names the database when it cannot be reached', async () => {
    const missingDatabase = new URL(database.url);
    missingDatabase.pathname = '/zappyo_database_that_does_not_exist';
    const broken = createDatabaseClient({ url: missingDatabase.toString() });
    const testApp = await buildTestApp({ database: broken });

    const response = await testApp.app.inject({ url: '/health/ready' });

    expect(response.statusCode).toBe(503);
    expect(ReadinessSchema.parse(response.json())).toEqual({
      status: 'unavailable',
      dependencies: { database: 'down' },
    });
    await testApp.close();
    await broken.$disconnect();
  });
});
