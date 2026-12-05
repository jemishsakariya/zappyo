import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createDatabaseClient, type DatabaseClient } from './client.js';
import { createIsolatedDatabase, type IsolatedDatabase } from './testing/index.js';
import { runInTransaction } from './transaction.js';

let isolated: IsolatedDatabase;
let database: DatabaseClient;

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  database = createDatabaseClient({ url: isolated.url, poolMax: 2 });
});

afterAll(async () => {
  await database.$disconnect();
  await isolated.drop();
});

describe('migrations', () => {
  it('apply to an empty database: every migration is recorded and pg_trgm is enabled', async () => {
    const migrations = await database.$queryRaw<
      Array<{ migration_name: string; finished_at: Date | null }>
    >`
      SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY migration_name`;
    const extensions = await database.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`;

    expect(migrations[0]?.migration_name).toBe('20261205000000_baseline');
    expect(migrations.every((migration) => migration.finished_at !== null)).toBe(true);
    expect(extensions).toHaveLength(1);
  });
});

describe('runInTransaction', () => {
  it('keeps the changes when the callback succeeds', async () => {
    await runInTransaction(database, async (transaction) => {
      await transaction.$executeRaw`CREATE TABLE kept_rows (id integer PRIMARY KEY)`;
      await transaction.$executeRaw`INSERT INTO kept_rows (id) VALUES (1)`;
    });

    const rows = await database.$queryRaw<Array<{ id: number }>>`SELECT id FROM kept_rows`;
    expect(rows).toEqual([{ id: 1 }]);
  });

  it('undoes every change when the callback throws', async () => {
    await expect(
      runInTransaction(database, async (transaction) => {
        await transaction.$executeRaw`CREATE TABLE rolled_back_rows (id integer PRIMARY KEY)`;
        await transaction.$executeRaw`INSERT INTO rolled_back_rows (id) VALUES (1)`;
        throw new Error('stop here');
      }),
    ).rejects.toThrow('stop here');

    const tables = await database.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*) FROM information_schema.tables WHERE table_name = 'rolled_back_rows'`;
    expect(tables[0]?.count).toBe(0n);
  });
});
