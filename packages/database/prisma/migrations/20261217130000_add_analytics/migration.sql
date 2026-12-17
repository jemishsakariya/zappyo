-- P7-BE-01 (decision 0030 section 5, BE-0031): the daily analytics summaries, the rollup marker per day, the
-- badge columns of games, and the raw events table, partitioned by day in its own PostgreSQL schema.

-- CreateEnum
CREATE TYPE "analytics_device" AS ENUM ('DESKTOP', 'MOBILE', 'TABLET', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "traffic_source" AS ENUM ('DIRECT', 'SEARCH_ENGINE', 'SOCIAL', 'REFERRAL', 'CAMPAIGN');

-- AlterTable
ALTER TABLE "games" ADD COLUMN     "has_hot_badge" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "has_top_badge" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "game_daily_statistics" (
    "id" UUID NOT NULL,
    "stat_date" DATE NOT NULL,
    "game_id" UUID NOT NULL,
    "device" "analytics_device" NOT NULL,
    "country" TEXT NOT NULL,
    "traffic_source" "traffic_source" NOT NULL,
    "page_views" INTEGER NOT NULL DEFAULT 0,
    "unique_visitors" INTEGER NOT NULL DEFAULT 0,
    "loaded_visitors" INTEGER NOT NULL DEFAULT 0,
    "player_loads" INTEGER NOT NULL DEFAULT 0,
    "launch_attempts" INTEGER NOT NULL DEFAULT 0,
    "successful_loads" INTEGER NOT NULL DEFAULT 0,
    "successful_loads_sdk_ready" INTEGER NOT NULL DEFAULT 0,
    "failed_loads" INTEGER NOT NULL DEFAULT 0,
    "failed_loads_timeout" INTEGER NOT NULL DEFAULT 0,
    "failed_loads_frame_failed" INTEGER NOT NULL DEFAULT 0,
    "failed_loads_game_error" INTEGER NOT NULL DEFAULT 0,
    "load_time_ms_sum" BIGINT NOT NULL DEFAULT 0,
    "load_time_count" INTEGER NOT NULL DEFAULT 0,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "session_seconds_sum" BIGINT NOT NULL DEFAULT 0,
    "game_starts" INTEGER NOT NULL DEFAULT 0,
    "game_overs" INTEGER NOT NULL DEFAULT 0,
    "favorites_added" INTEGER NOT NULL DEFAULT 0,
    "favorites_removed" INTEGER NOT NULL DEFAULT 0,
    "likes" INTEGER NOT NULL DEFAULT 0,
    "dislikes" INTEGER NOT NULL DEFAULT 0,
    "reports" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_daily_statistics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_daily_statistics" (
    "id" UUID NOT NULL,
    "stat_date" DATE NOT NULL,
    "device" "analytics_device" NOT NULL,
    "country" TEXT NOT NULL,
    "traffic_source" "traffic_source" NOT NULL,
    "page_views" INTEGER NOT NULL DEFAULT 0,
    "unique_visitors" INTEGER NOT NULL DEFAULT 0,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "zero_result_searches" INTEGER NOT NULL DEFAULT 0,
    "game_launches" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_daily_statistics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_daily_statistics" (
    "id" UUID NOT NULL,
    "stat_date" DATE NOT NULL,
    "category_id" UUID NOT NULL,
    "device" "analytics_device" NOT NULL,
    "country" TEXT NOT NULL,
    "traffic_source" "traffic_source" NOT NULL,
    "category_views" INTEGER NOT NULL DEFAULT 0,
    "unique_visitors" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_daily_statistics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "search_query_daily_statistics" (
    "id" UUID NOT NULL,
    "stat_date" DATE NOT NULL,
    "normalized_query" TEXT NOT NULL,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "zero_result_searches" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "search_query_daily_statistics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_rollup_days" (
    "stat_date" DATE NOT NULL,
    "rolled_up_at" TIMESTAMPTZ(3) NOT NULL,
    "finalized_at" TIMESTAMPTZ(3),
    "events_read" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "analytics_rollup_days_pkey" PRIMARY KEY ("stat_date")
);

-- CreateIndex
CREATE INDEX "game_daily_statistics_game_id_stat_date_idx" ON "game_daily_statistics"("game_id", "stat_date");

-- CreateIndex
CREATE UNIQUE INDEX "game_daily_statistics_key" ON "game_daily_statistics"("stat_date", "game_id", "device", "country", "traffic_source");

-- CreateIndex
CREATE UNIQUE INDEX "site_daily_statistics_key" ON "site_daily_statistics"("stat_date", "device", "country", "traffic_source");

-- CreateIndex
CREATE INDEX "category_daily_statistics_category_id_stat_date_idx" ON "category_daily_statistics"("category_id", "stat_date");

-- CreateIndex
CREATE UNIQUE INDEX "category_daily_statistics_key" ON "category_daily_statistics"("stat_date", "category_id", "device", "country", "traffic_source");

-- CreateIndex
CREATE UNIQUE INDEX "search_query_daily_statistics_key" ON "search_query_daily_statistics"("stat_date", "normalized_query");

-- AddForeignKey
ALTER TABLE "game_daily_statistics" ADD CONSTRAINT "game_daily_statistics_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_daily_statistics" ADD CONSTRAINT "category_daily_statistics_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ── Hand-written ────────────────────────────────────────────────────────────────────────────────────────

-- A country is a two-letter code, `OTHER` (summed small countries) or `UNKNOWN` (no CDN header).
ALTER TABLE "game_daily_statistics" ADD CONSTRAINT "game_daily_statistics_country_check"
  CHECK ("country" ~ '^([A-Z]{2}|OTHER|UNKNOWN)$');
ALTER TABLE "site_daily_statistics" ADD CONSTRAINT "site_daily_statistics_country_check"
  CHECK ("country" ~ '^([A-Z]{2}|OTHER|UNKNOWN)$');
ALTER TABLE "category_daily_statistics" ADD CONSTRAINT "category_daily_statistics_country_check"
  CHECK ("country" ~ '^([A-Z]{2}|OTHER|UNKNOWN)$');
ALTER TABLE "search_query_daily_statistics" ADD CONSTRAINT "search_query_daily_statistics_query_check"
  CHECK (length("normalized_query") BETWEEN 1 AND 100);

-- ── Raw events (BE-0031) ────────────────────────────────────────────────────────────────────────────────
-- Prisma cannot declare a partitioned table, and a table in `public` that the schema does not list would be
-- dropped by the next `prisma migrate diff`. Prisma reads only the `public` schema, so the raw events live in
-- the `analytics` schema, created here and changed only by hand-written migrations. Nothing references
-- them: an event may name a game that is later deleted, and a bulk insert must never fail on that.

CREATE SCHEMA "analytics";

CREATE TABLE "analytics"."analytics_events" (
  "id" UUID NOT NULL,
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  "received_at" TIMESTAMPTZ(3) NOT NULL,
  "event_name" TEXT NOT NULL,
  -- hash(per-tab id, daily salt); NULL without a tab id (Do Not Track, Global Privacy Control, API events).
  "visitor_hash" TEXT,
  "game_id" UUID,
  "category_id" UUID,
  "device" TEXT NOT NULL,
  "country" TEXT NOT NULL,
  "traffic_source" TEXT NOT NULL,
  "is_suspected_bot" BOOLEAN NOT NULL,
  "properties" JSONB NOT NULL,
  CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("occurred_at", "id"),
  CONSTRAINT "analytics_events_event_name_check" CHECK ("event_name" ~ '^[a-z_]{1,40}$'),
  CONSTRAINT "analytics_events_visitor_hash_check" CHECK ("visitor_hash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "analytics_events_device_check"
    CHECK ("device" IN ('DESKTOP', 'MOBILE', 'TABLET', 'UNKNOWN')),
  CONSTRAINT "analytics_events_country_check" CHECK ("country" ~ '^([A-Z]{2}|UNKNOWN)$'),
  CONSTRAINT "analytics_events_traffic_source_check"
    CHECK ("traffic_source" IN ('DIRECT', 'SEARCH_ENGINE', 'SOCIAL', 'REFERRAL', 'CAMPAIGN')),
  CONSTRAINT "analytics_events_properties_check" CHECK (jsonb_typeof("properties") = 'object')
) PARTITION BY RANGE ("occurred_at");

CREATE INDEX "analytics_events_event_name_occurred_at_idx"
  ON "analytics"."analytics_events" ("event_name", "occurred_at");
CREATE INDEX "analytics_events_game_id_occurred_at_idx"
  ON "analytics"."analytics_events" ("game_id", "occurred_at");

-- The partition of one UTC day: `analytics_events_20261217`.
CREATE FUNCTION "analytics"."event_partition_name"("day" DATE) RETURNS TEXT
  LANGUAGE sql IMMUTABLE
  AS $$ SELECT 'analytics_events_' || to_char("day", 'YYYYMMDD') $$;

-- Creates the partitions of `day_count` days from `first_day` that do not exist yet and returns how many it
-- created. Safe to call at any time and from two workers at once: an existing partition is skipped without
-- taking a lock on the parent table.
CREATE FUNCTION "analytics"."create_event_partitions"("first_day" DATE, "day_count" INTEGER)
  RETURNS INTEGER
  LANGUAGE plpgsql
  AS $$
DECLARE
  "partition_day" DATE;
  "created" INTEGER := 0;
BEGIN
  IF "day_count" < 1 OR "day_count" > 400 THEN
    RAISE EXCEPTION 'day_count must be between 1 and 400, got %', "day_count";
  END IF;
  FOR "offset_days" IN 0 .. "day_count" - 1 LOOP
    "partition_day" := "first_day" + "offset_days";
    IF to_regclass(format('analytics.%I', "analytics"."event_partition_name"("partition_day"))) IS NULL THEN
      BEGIN
        EXECUTE format(
          'CREATE TABLE analytics.%I PARTITION OF analytics.analytics_events FOR VALUES FROM (%L) TO (%L)',
          "analytics"."event_partition_name"("partition_day"),
          to_char("partition_day", 'YYYY-MM-DD') || ' 00:00:00+00',
          to_char("partition_day" + 1, 'YYYY-MM-DD') || ' 00:00:00+00'
        );
        "created" := "created" + 1;
      EXCEPTION WHEN duplicate_table OR unique_violation THEN
        -- Another worker created it a moment ago.
        NULL;
      END;
    END IF;
  END LOOP;
  RETURN "created";
END
$$;

-- The day of every partition that exists, oldest first.
CREATE FUNCTION "analytics"."event_partition_days"() RETURNS SETOF DATE
  LANGUAGE sql STABLE
  AS $$
    SELECT to_date(substring(c.relname FROM 'analytics_events_([0-9]{8})$'), 'YYYYMMDD') AS "day"
    FROM pg_inherits i
    JOIN pg_class c ON c.oid = i.inhrelid
    WHERE i.inhparent = 'analytics.analytics_events'::regclass
    ORDER BY 1
  $$;

-- Drops one day's partition, with every event in it. Returns false when it did not exist.
CREATE FUNCTION "analytics"."drop_event_partition"("day" DATE) RETURNS BOOLEAN
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF to_regclass(format('analytics.%I', "analytics"."event_partition_name"("day"))) IS NULL THEN
    RETURN false;
  END IF;
  EXECUTE format('DROP TABLE IF EXISTS analytics.%I', "analytics"."event_partition_name"("day"));
  RETURN true;
END
$$;

-- Yesterday to a week ahead, so events can be stored from the moment this migration has run.
SELECT "analytics"."create_event_partitions"((now() AT TIME ZONE 'UTC')::date - 1, 9);
