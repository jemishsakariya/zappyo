/**
 * The reviewed risks of each migration (migration-safety.ts, P8-BE-11). migration-safety.test.ts fails
 * when a migration has a risk that is not listed here, so a new risky statement is seen and argued for in
 * review before it reaches a live database.
 *
 * To add an entry, write why the statement is safe for the data that exists when it runs, or how the
 * change is split so the old code keeps working (add the new thing in one release, stop using the old one,
 * remove it in a later release). Prefer `CREATE INDEX CONCURRENTLY` in a migration of its own (Prisma runs
 * a migration without a transaction when it holds no `BEGIN`), `NOT VALID` then `VALIDATE CONSTRAINT`, and
 * a backfill job in the worker over an `UPDATE` in the migration.
 */
import type { MigrationRisk } from './migration-safety.js';

export interface ReviewedMigration {
  risks: readonly MigrationRisk[];
  reason: string;
}

/**
 * Every migration up to 20261217140000_add_performance_indexes is applied to an empty database by the first deploy
 * (nothing is live before launch), so none of these statements meets a row or a running old version.
 */
const BEFORE_LAUNCH =
  'Written before launch: the first production deploy applies it to an empty database, with no old version running.';

export const REVIEWED_MIGRATIONS: Readonly<Record<string, ReviewedMigration>> = {
  '20261205120000_remove_pending_enrolment_state': {
    risks: ['deletes-rows', 'rewrites-table', 'renames'],
    reason: BEFORE_LAUNCH,
  },
  '20261215100450_add_collections_homepage_and_players': {
    risks: ['blocking-index'],
    reason: BEFORE_LAUNCH,
  },
  '20261215140000_recount_catalogue_without_disabled_games': {
    risks: ['updates-rows'],
    reason: BEFORE_LAUNCH,
  },
  '20261216055058_add_seo_report_problem_and_runs': {
    risks: ['deletes-rows', 'not-null-without-default', 'scans-table'],
    reason: BEFORE_LAUNCH,
  },
  '20261216180000_add_developers_and_submissions': {
    risks: ['blocking-index', 'scans-table'],
    reason: BEFORE_LAUNCH,
  },
  '20261216200000_add_submission_upload_role': {
    risks: ['scans-table'],
    reason: BEFORE_LAUNCH,
  },
  '20261217120000_make_audit_logs_append_only': {
    risks: ['blocking-index'],
    reason: BEFORE_LAUNCH,
  },
  '20261217140000_add_performance_indexes': {
    risks: ['blocking-index'],
    reason: `${BEFORE_LAUNCH} After launch an index like these goes in a migration of its own with CREATE INDEX CONCURRENTLY.`,
  },
};
