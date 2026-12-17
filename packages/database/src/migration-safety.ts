/**
 * Finds the statements of a migration that are not safe on a live database (P8-BE-11). A deploy applies
 * migrations while the old API and worker still run (kyp/deployment.md section 8), and a rollback starts the
 * old images on the new schema, so a migration must be forward-only and additive: the old code must keep
 * working on the new schema, and no statement may hold a table locked for long.
 *
 * What counts as a risk (each must be reviewed, with its reason, in migration-review.ts):
 *
 * - `drops-data`: `DROP TABLE`, `DROP COLUMN`, `DROP SCHEMA`; the old code still reads them.
 * - `deletes-rows`: `DELETE FROM` or `TRUNCATE` run by the migration itself.
 * - `updates-rows`: an `UPDATE` run by the migration (a backfill locks every row it touches).
 * - `rewrites-table`: `ALTER COLUMN … TYPE`, which rewrites the table under an exclusive lock.
 * - `not-null-without-default`: `ADD COLUMN … NOT NULL` with no `DEFAULT` on a table with rows fails.
 * - `scans-table`: `SET NOT NULL`, or a constraint added to an existing table without `NOT VALID`.
 * - `blocking-index`: `CREATE INDEX` without `CONCURRENTLY` on a table the migration did not create, which
 *   blocks writes while it builds.
 * - `renames`: `RENAME`; the old code still uses the old name.
 *
 * Statements inside function bodies (dollar-quoted) and comments are not run by the migration, so they are
 * ignored. A table created in the same migration is empty, so indexes and constraints on it are not risks.
 */

export const MIGRATION_RISKS = [
  'drops-data',
  'deletes-rows',
  'updates-rows',
  'rewrites-table',
  'not-null-without-default',
  'scans-table',
  'blocking-index',
  'renames',
] as const;
export type MigrationRisk = (typeof MIGRATION_RISKS)[number];

export interface MigrationFinding {
  risk: MigrationRisk;
  /** The line the statement starts on, counted from 1. */
  line: number;
  /** The statement's first line, for the report. */
  statement: string;
}

/** Comments and dollar-quoted bodies blanked out, with every newline kept so line numbers still match. */
function withoutCommentsAndBodies(sql: string): string {
  const blank = (text: string): string => text.replaceAll(/[^\n]/g, ' ');
  return sql
    .replaceAll(/(\$[A-Za-z_]*\$)[\s\S]*?\1/g, blank)
    .replaceAll(/--[^\n]*/g, blank)
    .replaceAll(/'(?:[^']|'')*'/g, blank);
}

interface Statement {
  text: string;
  line: number;
}

function statementsOf(sql: string): Statement[] {
  const statements: Statement[] = [];
  let line = 1;
  for (const part of withoutCommentsAndBodies(sql).split(';')) {
    const leading = /^\s*/.exec(part)?.[0] ?? '';
    const text = part.trim();
    if (text !== '') {
      statements.push({ text, line: line + (leading.match(/\n/g)?.length ?? 0) });
    }
    line += part.match(/\n/g)?.length ?? 0;
  }
  return statements;
}

const TABLE_NAME = String.raw`(?:"?[A-Za-z_][\w]*"?\.)?"?([A-Za-z_][\w]*)"?`;

function tablesCreatedIn(statements: readonly Statement[]): Set<string> {
  const created = new Set<string>();
  const pattern = new RegExp(
    String.raw`^CREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${TABLE_NAME}`,
    'i',
  );
  for (const statement of statements) {
    const name = pattern.exec(statement.text)?.[1];
    if (name !== undefined) {
      created.add(name);
    }
  }
  return created;
}

function alteredTable(text: string): string | undefined {
  return new RegExp(
    String.raw`^ALTER\s+TABLE\s+(?:ONLY\s+)?(?:IF\s+EXISTS\s+)?${TABLE_NAME}`,
    'i',
  ).exec(text)?.[1];
}

function risksOf(text: string, createdTables: ReadonlySet<string>): MigrationRisk[] {
  const risks: MigrationRisk[] = [];
  const table = alteredTable(text);
  const isNewTable = table !== undefined && createdTables.has(table);
  if (/\bDROP\s+(?:TABLE|COLUMN|SCHEMA)\b/i.test(text)) {
    risks.push('drops-data');
  }
  if (/^(?:DELETE\s+FROM|TRUNCATE)\b/i.test(text)) {
    risks.push('deletes-rows');
  }
  if (/^UPDATE\b/i.test(text)) {
    risks.push('updates-rows');
  }
  if (/\bALTER\s+COLUMN\s+\S+\s+(?:SET\s+DATA\s+)?TYPE\b/i.test(text)) {
    risks.push('rewrites-table');
  }
  const addedColumns = text.match(/\bADD\s+COLUMN\b[^,]*/gi) ?? [];
  if (
    !isNewTable &&
    addedColumns.some((column) => /\bNOT\s+NULL\b/i.test(column) && !/\bDEFAULT\b/i.test(column))
  ) {
    risks.push('not-null-without-default');
  }
  const addsCheckedConstraint =
    /\bADD\s+CONSTRAINT\b/i.test(text) &&
    /\b(?:CHECK|FOREIGN\s+KEY)\b/i.test(text) &&
    !/\bNOT\s+VALID\b/i.test(text);
  if (/\bSET\s+NOT\s+NULL\b/i.test(text) || (!isNewTable && addsCheckedConstraint)) {
    risks.push('scans-table');
  }
  const indexed = new RegExp(
    String.raw`^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(CONCURRENTLY\s+)?[\s\S]*?\bON\s+(?:ONLY\s+)?${TABLE_NAME}`,
    'i',
  ).exec(text);
  if (indexed !== null && indexed[1] === undefined && !createdTables.has(indexed[2] ?? '')) {
    risks.push('blocking-index');
  }
  if (/\bRENAME\b/i.test(text)) {
    risks.push('renames');
  }
  return risks;
}

/** Every risky statement of one migration, in file order. */
export function migrationFindings(sql: string): MigrationFinding[] {
  const statements = statementsOf(sql);
  const createdTables = tablesCreatedIn(statements);
  const originalLines = sql.split('\n');
  return statements.flatMap((statement) =>
    risksOf(statement.text, createdTables).map((risk) => ({
      risk,
      line: statement.line,
      statement: (originalLines[statement.line - 1] ?? '').trim(),
    })),
  );
}

/** A migration folder name Prisma makes: a 14-digit UTC timestamp, then a snake_case name. */
export const MIGRATION_NAME_PATTERN = /^\d{14}_[a-z0-9_]+$/;
