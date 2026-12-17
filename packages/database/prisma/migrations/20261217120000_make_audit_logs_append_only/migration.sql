-- P7-BE-09: the audit viewer filters by action, and the audit log is append-only (decision 0030 section 7).

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at" DESC);

-- ── Hand-written: entries are never changed ─────────────────────────────────────────────────────────────

-- The same function as the submission history tables (migration 20261216180000): an UPDATE is refused.
-- Deletes stay possible (a future retention job); TRUNCATE in test helpers is not a row update.
CREATE TRIGGER "audit_logs_forbid_update" BEFORE UPDATE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "forbid_update"();
