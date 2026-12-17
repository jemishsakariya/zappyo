/**
 * P8-BE-11: every migration is forward-only and safe on a live database, or its risks were reviewed
 * (migration-review.ts). The first block checks the finder itself; the second runs it over
 * prisma/migrations.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { REVIEWED_MIGRATIONS } from './migration-review.js';
import { MIGRATION_NAME_PATTERN, migrationFindings } from './migration-safety.js';

const MIGRATIONS_DIRECTORY = path.resolve(import.meta.dirname, '../prisma/migrations');

const risksOf = (sql: string): string[] => migrationFindings(sql).map((finding) => finding.risk);

describe('migrationFindings', () => {
  it('finds nothing in a migration that only adds', () => {
    const sql = `-- CreateTable
CREATE TABLE "notes" ("id" UUID NOT NULL, "text" TEXT NOT NULL, CONSTRAINT "notes_pkey" PRIMARY KEY ("id"));
CREATE INDEX "notes_text_idx" ON "notes"("text");
ALTER TABLE "notes" ADD CONSTRAINT "notes_text_check" CHECK (length("text") > 0);
ALTER TABLE "games" ADD COLUMN "note" TEXT, ADD COLUMN "is_new" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX CONCURRENTLY "games_note_idx" ON "games"("note");
ALTER TABLE "games" ADD CONSTRAINT "games_note_fkey" FOREIGN KEY ("note") REFERENCES "notes"("id") NOT VALID;`;

    expect(migrationFindings(sql)).toEqual([]);
  });

  it('names each risk with the line its statement starts on', () => {
    const sql = `DROP TABLE "old";
ALTER TABLE "games"
  DROP COLUMN "legacy";
DELETE FROM "sessions";
TRUNCATE "reports";
UPDATE "games" SET "score" = 0;
ALTER TABLE "games" ALTER COLUMN "title" TYPE VARCHAR(200);
ALTER TABLE "games" ADD COLUMN "slug2" TEXT NOT NULL;
ALTER TABLE "games" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "games" ADD CONSTRAINT "games_score_check" CHECK ("score" >= 0);
CREATE UNIQUE INDEX "games_slug2_key" ON "games"("slug2");
ALTER TABLE "games" RENAME COLUMN "slug2" TO "short_slug";`;

    expect(migrationFindings(sql).map(({ risk, line }) => [risk, line])).toEqual([
      ['drops-data', 1],
      ['drops-data', 2],
      ['deletes-rows', 4],
      ['deletes-rows', 5],
      ['updates-rows', 6],
      ['rewrites-table', 7],
      ['not-null-without-default', 8],
      ['scans-table', 9],
      ['scans-table', 10],
      ['blocking-index', 11],
      ['renames', 12],
    ]);
  });

  it('ignores comments, quoted text and function bodies the migration does not run', () => {
    const sql = `-- DROP TABLE "games"; the comment is not run
CREATE FUNCTION forget() RETURNS void AS $$
BEGIN
  DELETE FROM "sessions";
  UPDATE "games" SET "score" = 0;
END;
$$ LANGUAGE plpgsql;
CREATE TABLE "words" ("text" TEXT NOT NULL DEFAULT 'DROP TABLE x; RENAME');`;

    expect(risksOf(sql)).toEqual([]);
  });

  it('treats a schema-qualified table created in the same migration as new', () => {
    const sql = `CREATE TABLE "analytics"."events" ("id" BIGINT NOT NULL);
CREATE INDEX "events_id_idx" ON "analytics"."events"("id");`;

    expect(risksOf(sql)).toEqual([]);
  });
});

describe('the migrations in prisma/migrations', () => {
  const names = readdirSync(MIGRATIONS_DIRECTORY, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  it('are forward-only folders with one migration.sql each and Prisma names', () => {
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(name).toMatch(MIGRATION_NAME_PATTERN);
      expect(readdirSync(path.join(MIGRATIONS_DIRECTORY, name))).toEqual(['migration.sql']);
    }
    expect(new Set(names.map((name) => name.slice(0, 14))).size).toBe(names.length);
    expect(existsSync(path.join(MIGRATIONS_DIRECTORY, 'migration_lock.toml'))).toBe(true);
  });

  it.each(names)('%s has no risk that was not reviewed', (name) => {
    const sql = readFileSync(path.join(MIGRATIONS_DIRECTORY, name, 'migration.sql'), 'utf8');
    const reviewed = new Set<string>(REVIEWED_MIGRATIONS[name]?.risks ?? []);
    const unreviewed = migrationFindings(sql).filter((finding) => !reviewed.has(finding.risk));

    expect(
      unreviewed.map(
        (finding) => `${finding.risk} at line ${String(finding.line)}: ${finding.statement}`,
      ),
    ).toEqual([]);
  });

  it('review only migrations that exist, each with a reason', () => {
    for (const [name, review] of Object.entries(REVIEWED_MIGRATIONS)) {
      expect(names).toContain(name);
      expect(review.reason.length).toBeGreaterThan(20);
    }
  });
});
