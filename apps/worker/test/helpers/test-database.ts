/**
 * Give one test file its own database, copied from the migrated template (kyp/backend/testing.md
 * section 2). Call `useTestDatabase()` at the top of an integration test file.
 */
import { createDatabaseClient, type DatabaseClient } from '@zappyo/database';
import { createIsolatedDatabase, type IsolatedDatabase } from '@zappyo/database/testing';
import { afterAll, beforeAll, inject } from 'vitest';

export interface TestDatabase {
  /** The file's own database client. Available inside tests and hooks, not at import time. */
  readonly client: DatabaseClient;
  /** Its connection URL, for building the app with this database. */
  readonly url: string;
}

export function useTestDatabase(): TestDatabase {
  let isolated: IsolatedDatabase | undefined;
  let client: DatabaseClient | undefined;

  beforeAll(async () => {
    isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
    client = createDatabaseClient({ url: isolated.url, poolMax: 2 });
  });

  afterAll(async () => {
    await client?.$disconnect();
    await isolated?.drop();
  });

  return {
    get client() {
      if (client === undefined) {
        throw new Error('The test database is ready only inside tests and hooks.');
      }
      return client;
    },
    get url() {
      if (isolated === undefined) {
        throw new Error('The test database is ready only inside tests and hooks.');
      }
      return isolated.url;
    },
  };
}
