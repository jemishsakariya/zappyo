-- P4-BE-05: what is wrong with each SEO report row, and when the reports were last built.
-- Nothing has written report rows before this migration; the report job rebuilds them all on its next run,
-- so any row that exists is removed rather than given a made-up problem.
DELETE FROM "seo_report_items";

-- AlterTable
ALTER TABLE "seo_report_items" ADD COLUMN "problem" TEXT NOT NULL;

-- Metadata rows are `MISSING` or `TOO_LONG`; link rows are `NOT_FOUND` or `UNPUBLISHED` and name their path.
ALTER TABLE "seo_report_items" ADD CONSTRAINT "seo_report_items_problem_check" CHECK (
  ("report_type" = 'MISSING_METADATA' AND "problem" IN ('MISSING', 'TOO_LONG') AND "link_path" IS NULL)
  OR ("report_type" = 'BROKEN_LINK' AND "problem" IN ('NOT_FOUND', 'UNPUBLISHED') AND "link_path" IS NOT NULL)
);

-- CreateTable
CREATE TABLE "seo_report_runs" (
    "id" UUID NOT NULL,
    "checked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "missing_metadata_count" INTEGER NOT NULL,
    "broken_link_count" INTEGER NOT NULL,

    CONSTRAINT "seo_report_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "seo_report_runs_counts_check" CHECK ("missing_metadata_count" >= 0 AND "broken_link_count" >= 0)
);
