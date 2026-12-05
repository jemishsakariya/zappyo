/**
 * P1-BE-07: two test files (isolation-a and isolation-b) write rows into a table with the same name. Each
 * must see only its own row, whichever order or in parallel they run.
 */
import { describe, expect, it } from 'vitest';

import { useTestDatabase } from '../helpers/test-database.js';

const database = useTestDatabase();

describe('test database isolation (file b)', () => {
  it('sees only the row this file wrote', async () => {
    await database.client.$executeRaw`CREATE TABLE isolation_probe (written_by text NOT NULL)`;
    await database.client.$executeRaw`INSERT INTO isolation_probe (written_by) VALUES ('b')`;

    const rows = await database.client.$queryRaw<Array<{ written_by: string }>>`
      SELECT written_by FROM isolation_probe`;

    expect(rows).toEqual([{ written_by: 'b' }]);
  });
});
