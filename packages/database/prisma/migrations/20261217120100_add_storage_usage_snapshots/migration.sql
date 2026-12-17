-- P7-BE-08: the daily `measure-storage-usage` snapshots (decision 0030 section 5).

-- CreateTable
CREATE TABLE "storage_usage_snapshots" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "measured_at" TIMESTAMPTZ(3) NOT NULL,
    "total_bytes" BIGINT NOT NULL,
    "buckets" JSONB NOT NULL,
    "biggest_games" JSONB NOT NULL,
    "inactive_builds" JSONB NOT NULL,
    "temporary_bytes" BIGINT NOT NULL,
    "temporary_file_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "storage_usage_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "storage_usage_snapshots_date_key" ON "storage_usage_snapshots"("date");

-- ── Hand-written: sizes are never negative ──────────────────────────────────────────────────────────────

ALTER TABLE "storage_usage_snapshots" ADD CONSTRAINT "storage_usage_snapshots_total_bytes_check"
  CHECK ("total_bytes" >= 0);
ALTER TABLE "storage_usage_snapshots" ADD CONSTRAINT "storage_usage_snapshots_temporary_bytes_check"
  CHECK ("temporary_bytes" >= 0);
ALTER TABLE "storage_usage_snapshots" ADD CONSTRAINT "storage_usage_snapshots_temporary_file_count_check"
  CHECK ("temporary_file_count" >= 0);
