-- CreateEnum
CREATE TYPE "AdProviderKey" AS ENUM ('internal_promo', 'adsense_display', 'h5_games_ads');

-- CreateEnum
CREATE TYPE "AdFormat" AS ENUM ('DISPLAY', 'INTERSTITIAL', 'REWARDED');

-- CreateEnum
CREATE TYPE "AdDevice" AS ENUM ('DESKTOP', 'PHONE');

-- CreateEnum
CREATE TYPE "AdPageType" AS ENUM ('home', 'category', 'tag', 'collection', 'games_list', 'search', 'game', 'blog_list', 'blog_post');

-- CreateEnum
CREATE TYPE "AdCampaignKind" AS ENUM ('PROMO', 'SPONSOR');

-- CreateEnum
CREATE TYPE "AdConnectionStatus" AS ENUM ('NOT_CHECKED', 'OK', 'PROBLEM');

-- CreateTable
CREATE TABLE "ad_providers" (
    "id" UUID NOT NULL,
    "key" "AdProviderKey" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "public_config" JSONB NOT NULL DEFAULT '{}',
    "secret_config_encrypted" TEXT,
    "connection_status" "AdConnectionStatus" NOT NULL DEFAULT 'NOT_CHECKED',
    "connection_message" TEXT NOT NULL DEFAULT '',
    "last_checked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ad_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_placements" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "page_types" "AdPageType"[],
    "devices" "AdDevice"[],
    "desktop_width" INTEGER NOT NULL,
    "desktop_height" INTEGER NOT NULL,
    "phone_width" INTEGER NOT NULL,
    "phone_height" INTEGER NOT NULL,
    "filled_by" "AdProviderKey",
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ad_placements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_units" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "format" "AdFormat" NOT NULL,
    "name" TEXT NOT NULL,
    "provider_unit_id" TEXT NOT NULL DEFAULT '',
    "placement_id" UUID,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ad_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_campaigns" (
    "id" UUID NOT NULL,
    "kind" "AdCampaignKind" NOT NULL,
    "name" TEXT NOT NULL,
    "image_media_id" UUID NOT NULL,
    "target_url" TEXT NOT NULL,
    "alt_text" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ad_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_campaign_placements" (
    "campaign_id" UUID NOT NULL,
    "placement_id" UUID NOT NULL,

    CONSTRAINT "ad_campaign_placements_pkey" PRIMARY KEY ("campaign_id","placement_id")
);

-- CreateTable
CREATE TABLE "ad_reporting_snapshots" (
    "id" UUID NOT NULL,
    "provider_key" "AdProviderKey" NOT NULL,
    "report_date" DATE NOT NULL,
    "placement_key" TEXT NOT NULL DEFAULT '',
    "game_id" UUID,
    "device" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "dimension_key" TEXT NOT NULL,
    "ad_requests" BIGINT NOT NULL DEFAULT 0,
    "impressions" BIGINT NOT NULL DEFAULT 0,
    "clicks" BIGINT NOT NULL DEFAULT 0,
    "estimated_earnings_micros" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_reporting_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ad_providers_key_key" ON "ad_providers"("key");

-- CreateIndex
CREATE UNIQUE INDEX "ad_placements_key_key" ON "ad_placements"("key");

-- CreateIndex
CREATE INDEX "ad_placements_sort_order_idx" ON "ad_placements"("sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "ad_units_placement_id_key" ON "ad_units"("placement_id");

-- CreateIndex
CREATE INDEX "ad_units_provider_id_idx" ON "ad_units"("provider_id");

-- CreateIndex
CREATE INDEX "ad_campaigns_image_media_id_idx" ON "ad_campaigns"("image_media_id");

-- CreateIndex
CREATE INDEX "ad_campaigns_is_enabled_ends_at_idx" ON "ad_campaigns"("is_enabled", "ends_at");

-- CreateIndex
CREATE INDEX "ad_campaign_placements_placement_id_idx" ON "ad_campaign_placements"("placement_id");

-- CreateIndex
CREATE INDEX "ad_reporting_snapshots_report_date_idx" ON "ad_reporting_snapshots"("report_date");

-- CreateIndex
CREATE UNIQUE INDEX "ad_reporting_snapshots_provider_key_report_date_dimension_k_key" ON "ad_reporting_snapshots"("provider_key", "report_date", "dimension_key");

-- AddForeignKey
ALTER TABLE "ad_units" ADD CONSTRAINT "ad_units_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "ad_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_units" ADD CONSTRAINT "ad_units_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "ad_placements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_image_media_id_fkey" FOREIGN KEY ("image_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_campaign_placements" ADD CONSTRAINT "ad_campaign_placements_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "ad_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_campaign_placements" ADD CONSTRAINT "ad_campaign_placements_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "ad_placements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules the database keeps (kyp/backend/database-design.md section 9).
ALTER TABLE "ad_placements"
  ADD CONSTRAINT "ad_placements_key_format" CHECK ("key" ~ '^[a-z][a-z0-9_]{1,62}$'),
  ADD CONSTRAINT "ad_placements_sizes_positive" CHECK (
    "desktop_width" > 0 AND "desktop_height" > 0 AND "phone_width" > 0 AND "phone_height" > 0
  );
ALTER TABLE "ad_campaigns"
  ADD CONSTRAINT "ad_campaigns_ends_after_start" CHECK ("ends_at" IS NULL OR "ends_at" > "starts_at");
ALTER TABLE "ad_units"
  ADD CONSTRAINT "ad_units_display_only_in_placements" CHECK ("placement_id" IS NULL OR "format" = 'DISPLAY');
