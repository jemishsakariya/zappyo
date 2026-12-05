-- Two-factor is optional (kyp/decisions/0019-optional-admin-two-factor.md): a sign-in never waits for
-- enrolment any more. Sessions still in that state are ended, then the state is removed.
DELETE FROM "admin_sessions" WHERE "state" = 'PENDING_ENROLMENT';

-- AlterEnum
BEGIN;
CREATE TYPE "admin_session_state_new" AS ENUM ('PENDING_TOTP', 'ACTIVE');
ALTER TABLE "admin_sessions" ALTER COLUMN "state" TYPE "admin_session_state_new" USING ("state"::text::"admin_session_state_new");
ALTER TYPE "admin_session_state" RENAME TO "admin_session_state_old";
ALTER TYPE "admin_session_state_new" RENAME TO "admin_session_state";
DROP TYPE "public"."admin_session_state_old";
COMMIT;
