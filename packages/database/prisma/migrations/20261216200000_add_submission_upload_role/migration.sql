-- P6-BE-05 (decision BE-0029): a submission's upload session records which file it carries, so the
-- complete step knows the role before a submission_files row exists.
ALTER TABLE "upload_sessions" ADD COLUMN "submission_file_role" "submission_file_role";

-- ── Hand-written ────────────────────────────────────────────────────────────────────────────────────────

-- A role belongs to a submission's upload and to nothing else.
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_submission_role_check"
  CHECK (("submission_id" IS NULL) = ("submission_file_role" IS NULL));
