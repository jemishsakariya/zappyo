-- CreateEnum
CREATE TYPE "media_kind" AS ENUM ('IMAGE', 'VIDEO', 'GIF');

-- CreateEnum
CREATE TYPE "media_status" AS ENUM ('PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "game_status" AS ENUM ('DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'HIDDEN', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "integration_method" AS ENUM ('ZIP_UPLOAD', 'FOLDER_UPLOAD', 'EXTERNAL_URL', 'CUSTOM');

-- CreateEnum
CREATE TYPE "game_type" AS ENUM ('UNITY_WEBGL', 'HTML5', 'PHASER', 'GODOT', 'CONSTRUCT', 'PLAYCANVAS', 'THREEJS', 'EXTERNAL_IFRAME', 'CUSTOM');

-- CreateEnum
CREATE TYPE "external_check_status" AS ENUM ('VALID', 'INVALID', 'UNREACHABLE');

-- CreateEnum
CREATE TYPE "age_classification" AS ENUM ('ALL_AGES', 'CHILD_DIRECTED', 'TEEN', 'MATURE');

-- CreateEnum
CREATE TYPE "build_status" AS ENUM ('UPLOADING', 'QUEUED', 'SCANNING', 'PROCESSING', 'READY', 'FAILED', 'REJECTED');

-- CreateEnum
CREATE TYPE "build_processing_stage" AS ENUM ('DOWNLOAD', 'ARCHIVE_CHECK', 'MALWARE_SCAN', 'EXTRACT', 'FILE_CHECK', 'DETECT', 'CONFIGURE', 'STORE', 'FINALIZE');

-- CreateEnum
CREATE TYPE "game_orientation" AS ENUM ('ANY', 'LANDSCAPE', 'PORTRAIT');

-- CreateEnum
CREATE TYPE "upload_purpose" AS ENUM ('GAME_BUILD', 'MEDIA', 'SUBMISSION_FILE');

-- CreateEnum
CREATE TYPE "upload_kind" AS ENUM ('ZIP', 'FOLDER', 'SINGLE_FILE');

-- CreateEnum
CREATE TYPE "upload_status" AS ENUM ('OPEN', 'COMPLETED', 'ABORTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "game_media_role" AS ENUM ('ICON', 'THUMBNAIL', 'FEATURED', 'BANNER', 'SCREENSHOT', 'PREVIEW_VIDEO', 'SOCIAL');

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parent_id" UUID,
    "description_html" TEXT NOT NULL DEFAULT '',
    "icon_media_id" UUID,
    "banner_media_id" UUID,
    "color_hue" INTEGER,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "is_indexable" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "games_count" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "is_indexable" BOOLEAN NOT NULL DEFAULT true,
    "games_count" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "kind" "media_kind" NOT NULL,
    "status" "media_status" NOT NULL DEFAULT 'PROCESSING',
    "storage_prefix" TEXT NOT NULL,
    "original_file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "size_bytes" BIGINT NOT NULL,
    "variants" JSONB NOT NULL DEFAULT '[]',
    "alt_text" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL DEFAULT '',
    "checksum_sha256" TEXT NOT NULL,
    "uploaded_by_admin_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "games" (
    "id" UUID NOT NULL,
    "game_key" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "short_description" TEXT NOT NULL DEFAULT '',
    "long_description_html" TEXT NOT NULL DEFAULT '',
    "how_to_play_html" TEXT NOT NULL DEFAULT '',
    "features_html" TEXT NOT NULL DEFAULT '',
    "tips_html" TEXT NOT NULL DEFAULT '',
    "additional_content_html" TEXT NOT NULL DEFAULT '',
    "controls" JSONB NOT NULL DEFAULT '[]',
    "status" "game_status" NOT NULL DEFAULT 'DRAFT',
    "integration_method" "integration_method" NOT NULL,
    "game_type" "game_type",
    "active_build_id" UUID,
    "external_url" TEXT,
    "external_check_status" "external_check_status",
    "external_check_reason" TEXT,
    "external_checked_at" TIMESTAMPTZ(3),
    "primary_category_id" UUID,
    "developer_name" TEXT NOT NULL DEFAULT '',
    "developer_website" TEXT,
    "publisher" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL DEFAULT 'en',
    "age_classification" "age_classification" NOT NULL DEFAULT 'ALL_AGES',
    "license_info" TEXT NOT NULL DEFAULT '',
    "is_license_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "is_ads_enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_disabled" BOOLEAN NOT NULL DEFAULT false,
    "supported_devices" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "released_at" DATE,
    "published_at" TIMESTAMPTZ(3),
    "scheduled_publish_at" TIMESTAMPTZ(3),
    "content_updated_at" TIMESTAMPTZ(3),
    "plays_count" BIGINT NOT NULL DEFAULT 0,
    "likes_count" BIGINT NOT NULL DEFAULT 0,
    "dislikes_count" BIGINT NOT NULL DEFAULT 0,
    "favorites_count" BIGINT NOT NULL DEFAULT 0,
    "trending_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "popularity_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_builds" (
    "id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "status" "build_status" NOT NULL DEFAULT 'UPLOADING',
    "processing_stage" "build_processing_stage",
    "progress_percent" INTEGER NOT NULL DEFAULT 0,
    "upload_session_id" UUID,
    "storage_prefix" TEXT NOT NULL,
    "entry_point" TEXT,
    "detected_game_type" "game_type",
    "game_type_override" "game_type",
    "detection_details" JSONB,
    "file_count" INTEGER,
    "total_size_bytes" BIGINT,
    "checksum_sha256" TEXT,
    "scan_result" JSONB,
    "error_code" TEXT,
    "error_message" TEXT,
    "processing_log" JSONB NOT NULL DEFAULT '[]',
    "is_cancel_requested" BOOLEAN NOT NULL DEFAULT false,
    "version_note" TEXT NOT NULL DEFAULT '',
    "uploaded_by_admin_id" UUID,
    "processed_at" TIMESTAMPTZ(3),
    "activated_at" TIMESTAMPTZ(3),
    "files_deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_builds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_runtime_configs" (
    "id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "aspect_ratio" TEXT NOT NULL DEFAULT '16:9',
    "orientation" "game_orientation" NOT NULL DEFAULT 'ANY',
    "is_fullscreen_allowed" BOOLEAN NOT NULL DEFAULT true,
    "is_desktop_only" BOOLEAN NOT NULL DEFAULT false,
    "loading_timeout_seconds" INTEGER NOT NULL DEFAULT 60,
    "iframe_permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sandbox_flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_cross_origin_isolated" BOOLEAN NOT NULL DEFAULT false,
    "network_allowlist" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "extra_headers" JSONB NOT NULL DEFAULT '{}',
    "runtime_parameters" JSONB NOT NULL DEFAULT '{}',
    "sdk_capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "min_memory_mb" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_runtime_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "upload_sessions" (
    "id" UUID NOT NULL,
    "purpose" "upload_purpose" NOT NULL,
    "kind" "upload_kind" NOT NULL,
    "status" "upload_status" NOT NULL DEFAULT 'OPEN',
    "game_id" UUID,
    "storage_key" TEXT NOT NULL,
    "multipart_upload_id" TEXT,
    "file_name" TEXT NOT NULL,
    "declared_size_bytes" BIGINT NOT NULL,
    "declared_checksum_sha256" TEXT,
    "manifest" JSONB,
    "created_by_admin_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "upload_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_media" (
    "id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "media_asset_id" UUID NOT NULL,
    "role" "game_media_role" NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_categories" (
    "game_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_categories_pkey" PRIMARY KEY ("game_id","category_id")
);

-- CreateTable
CREATE TABLE "game_tags" (
    "game_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_tags_pkey" PRIMARY KEY ("game_id","tag_id")
);

-- CreateIndex
CREATE INDEX "categories_parent_id_sort_order_idx" ON "categories"("parent_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "tags_slug_key" ON "tags"("slug") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "media_assets_kind_created_at_idx" ON "media_assets"("kind", "created_at" DESC);

-- CreateIndex
CREATE INDEX "media_assets_checksum_sha256_idx" ON "media_assets"("checksum_sha256");

-- CreateIndex
CREATE UNIQUE INDEX "games_game_key_key" ON "games"("game_key");

-- CreateIndex
CREATE UNIQUE INDEX "games_active_build_id_key" ON "games"("active_build_id");

-- CreateIndex
CREATE INDEX "games_status_published_at_idx" ON "games"("status", "published_at" DESC);

-- CreateIndex
CREATE INDEX "games_status_popularity_score_idx" ON "games"("status", "popularity_score" DESC);

-- CreateIndex
CREATE INDEX "games_status_trending_score_idx" ON "games"("status", "trending_score" DESC);

-- CreateIndex
CREATE INDEX "games_status_sort_order_idx" ON "games"("status", "sort_order");

-- CreateIndex
CREATE INDEX "games_primary_category_id_idx" ON "games"("primary_category_id");

-- CreateIndex
CREATE INDEX "games_scheduled_publish_at_idx" ON "games"("scheduled_publish_at") WHERE (status = 'SCHEDULED');

-- CreateIndex
CREATE UNIQUE INDEX "games_slug_key" ON "games"("slug") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "game_builds_upload_session_id_key" ON "game_builds"("upload_session_id");

-- CreateIndex
CREATE INDEX "game_builds_game_id_created_at_idx" ON "game_builds"("game_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "game_builds_status_idx" ON "game_builds"("status");

-- CreateIndex
CREATE UNIQUE INDEX "game_builds_game_id_version_number_key" ON "game_builds"("game_id", "version_number");

-- CreateIndex
CREATE UNIQUE INDEX "game_runtime_configs_game_id_key" ON "game_runtime_configs"("game_id");

-- CreateIndex
CREATE INDEX "upload_sessions_status_expires_at_idx" ON "upload_sessions"("status", "expires_at");

-- CreateIndex
CREATE INDEX "upload_sessions_game_id_idx" ON "upload_sessions"("game_id");

-- CreateIndex
CREATE INDEX "game_media_game_id_role_sort_order_idx" ON "game_media"("game_id", "role", "sort_order");

-- CreateIndex
CREATE INDEX "game_media_media_asset_id_idx" ON "game_media"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_media_single_role_key" ON "game_media"("game_id", "role") WHERE (role <> 'SCREENSHOT');

-- CreateIndex
CREATE INDEX "game_categories_category_id_game_id_idx" ON "game_categories"("category_id", "game_id");

-- CreateIndex
CREATE INDEX "game_tags_tag_id_game_id_idx" ON "game_tags"("tag_id", "game_id");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_icon_media_id_fkey" FOREIGN KEY ("icon_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_banner_media_id_fkey" FOREIGN KEY ("banner_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_admin_id_fkey" FOREIGN KEY ("uploaded_by_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "games" ADD CONSTRAINT "games_active_build_id_fkey" FOREIGN KEY ("active_build_id") REFERENCES "game_builds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "games" ADD CONSTRAINT "games_primary_category_id_fkey" FOREIGN KEY ("primary_category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_builds" ADD CONSTRAINT "game_builds_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_builds" ADD CONSTRAINT "game_builds_upload_session_id_fkey" FOREIGN KEY ("upload_session_id") REFERENCES "upload_sessions"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_builds" ADD CONSTRAINT "game_builds_uploaded_by_admin_id_fkey" FOREIGN KEY ("uploaded_by_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_runtime_configs" ADD CONSTRAINT "game_runtime_configs_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_media" ADD CONSTRAINT "game_media_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_media" ADD CONSTRAINT "game_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_categories" ADD CONSTRAINT "game_categories_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_categories" ADD CONSTRAINT "game_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_tags" ADD CONSTRAINT "game_tags_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_tags" ADD CONSTRAINT "game_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Added by hand (kyp/backend/database-design.md section 13): checks Prisma cannot express. ──────────────

-- Slugs follow the slug rule (kyp/api-design.md section 3). The schemas check first; these are the guard.
ALTER TABLE "categories" ADD CONSTRAINT "categories_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);
ALTER TABLE "tags" ADD CONSTRAINT "tags_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);
ALTER TABLE "games" ADD CONSTRAINT "games_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);

-- The game key is the game's host name label (decision 0013): 4 to 32 lowercase letters and digits.
ALTER TABLE "games" ADD CONSTRAINT "games_game_key_format_check" CHECK ("game_key" ~ '^[a-z0-9]{4,32}$');

-- A published game has a publication time and something to play: an active build or an external URL.
ALTER TABLE "games" ADD CONSTRAINT "games_published_is_playable_check"
  CHECK ("status" <> 'PUBLISHED'
    OR ("published_at" IS NOT NULL AND ("active_build_id" IS NOT NULL OR "external_url" IS NOT NULL)));

-- A scheduled game has the time it will publish.
ALTER TABLE "games" ADD CONSTRAINT "games_scheduled_has_time_check"
  CHECK ("status" <> 'SCHEDULED' OR "scheduled_publish_at" IS NOT NULL);

-- Counters never go below zero.
ALTER TABLE "games" ADD CONSTRAINT "games_counters_check"
  CHECK ("plays_count" >= 0 AND "likes_count" >= 0 AND "dislikes_count" >= 0 AND "favorites_count" >= 0);
ALTER TABLE "categories" ADD CONSTRAINT "categories_games_count_check" CHECK ("games_count" >= 0);
ALTER TABLE "tags" ADD CONSTRAINT "tags_games_count_check" CHECK ("games_count" >= 0);

-- A category is never its own parent (deeper cycles and the depth limit are checked in the service).
ALTER TABLE "categories" ADD CONSTRAINT "categories_not_own_parent_check" CHECK ("parent_id" <> "id");
ALTER TABLE "categories" ADD CONSTRAINT "categories_color_hue_check"
  CHECK ("color_hue" IS NULL OR "color_hue" BETWEEN 0 AND 359);

ALTER TABLE "game_builds" ADD CONSTRAINT "game_builds_version_number_check" CHECK ("version_number" >= 1);
ALTER TABLE "game_builds" ADD CONSTRAINT "game_builds_progress_percent_check"
  CHECK ("progress_percent" BETWEEN 0 AND 100);

ALTER TABLE "game_runtime_configs" ADD CONSTRAINT "game_runtime_configs_loading_timeout_check"
  CHECK ("loading_timeout_seconds" BETWEEN 5 AND 600);

ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_size_bytes_check" CHECK ("size_bytes" >= 0);
ALTER TABLE "upload_sessions" ADD CONSTRAINT "upload_sessions_declared_size_bytes_check"
  CHECK ("declared_size_bytes" >= 0);
