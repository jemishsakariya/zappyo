-- CreateEnum
CREATE TYPE "content_status" AS ENUM ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED');

-- CreateEnum
CREATE TYPE "homepage_section_type" AS ENUM ('FEATURED', 'TRENDING', 'NEW', 'MOST_PLAYED', 'RECOMMENDED', 'RECENTLY_PLAYED', 'FAVORITES', 'CATEGORIES', 'CATEGORY', 'COLLECTION', 'MANUAL', 'PROMO_BANNER', 'SEO_TEXT', 'AD_SLOT', 'DEVELOPER_CTA');

-- CreateEnum
CREATE TYPE "player_auth_token_purpose" AS ENUM ('EMAIL_VERIFY', 'PASSWORD_RESET');

-- AlterTable
ALTER TABLE "games" ADD COLUMN     "search_keywords" TEXT NOT NULL DEFAULT '',
-- Changed by hand: a stored generated column (kyp/backend/database-design.md section 12). Weights: title A,
-- tag and category names B, short description C, long description (tags removed) D.
ADD COLUMN     "search_vector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english'::regconfig, "title"), 'A')
  || setweight(to_tsvector('english'::regconfig, "search_keywords"), 'B')
  || setweight(to_tsvector('english'::regconfig, "short_description"), 'C')
  || setweight(to_tsvector('english'::regconfig, regexp_replace("long_description_html", '<[^>]*>', ' ', 'g')), 'D')
) STORED;

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description_html" TEXT NOT NULL DEFAULT '',
    "cover_media_id" UUID,
    "status" "content_status" NOT NULL DEFAULT 'DRAFT',
    "is_indexable" BOOLEAN NOT NULL DEFAULT true,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_games" (
    "collection_id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "collection_games_pkey" PRIMARY KEY ("collection_id","game_id")
);

-- CreateTable
CREATE TABLE "homepage_sections" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "homepage_section_type" NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "homepage_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homepage_section_games" (
    "section_id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "homepage_section_games_pkey" PRIMARY KEY ("section_id","game_id")
);

-- CreateTable
CREATE TABLE "player_users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "email_verified_at" TIMESTAMPTZ(3),
    "preferences" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "player_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_sessions" (
    "id" UUID NOT NULL,
    "player_user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "csrf_token_hash" TEXT NOT NULL,
    "user_agent" TEXT,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "player_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_auth_tokens" (
    "id" UUID NOT NULL,
    "player_user_id" UUID NOT NULL,
    "purpose" "player_auth_token_purpose" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "player_auth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_favorites" (
    "player_user_id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "game_favorites_pkey" PRIMARY KEY ("player_user_id","game_id")
);

-- CreateTable
CREATE TABLE "game_play_history" (
    "player_user_id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "last_played_at" TIMESTAMPTZ(3) NOT NULL,
    "play_count" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "game_play_history_pkey" PRIMARY KEY ("player_user_id","game_id")
);

-- CreateTable
CREATE TABLE "game_ratings" (
    "id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "player_user_id" UUID,
    "visitor_hash" TEXT,
    "value" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_ratings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_progress" (
    "player_user_id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "saved_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "game_progress_pkey" PRIMARY KEY ("player_user_id","game_id")
);

-- CreateIndex
CREATE INDEX "collections_cover_media_id_idx" ON "collections"("cover_media_id");

-- CreateIndex
CREATE UNIQUE INDEX "collections_slug_key" ON "collections"("slug") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "collection_games_collection_id_sort_order_idx" ON "collection_games"("collection_id", "sort_order");

-- CreateIndex
CREATE INDEX "collection_games_game_id_idx" ON "collection_games"("game_id");

-- CreateIndex
CREATE UNIQUE INDEX "homepage_sections_key_key" ON "homepage_sections"("key");

-- CreateIndex
CREATE INDEX "homepage_sections_sort_order_idx" ON "homepage_sections"("sort_order");

-- CreateIndex
CREATE INDEX "homepage_section_games_section_id_sort_order_idx" ON "homepage_section_games"("section_id", "sort_order");

-- CreateIndex
CREATE INDEX "homepage_section_games_game_id_idx" ON "homepage_section_games"("game_id");

-- CreateIndex
CREATE UNIQUE INDEX "player_users_email_key" ON "player_users"("email") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "player_sessions_token_hash_key" ON "player_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "player_sessions_player_user_id_revoked_at_idx" ON "player_sessions"("player_user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "player_sessions_expires_at_idx" ON "player_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "player_auth_tokens_token_hash_key" ON "player_auth_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "player_auth_tokens_player_user_id_idx" ON "player_auth_tokens"("player_user_id");

-- CreateIndex
CREATE INDEX "game_favorites_player_user_id_created_at_idx" ON "game_favorites"("player_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "game_favorites_game_id_idx" ON "game_favorites"("game_id");

-- CreateIndex
CREATE INDEX "game_play_history_player_user_id_last_played_at_idx" ON "game_play_history"("player_user_id", "last_played_at" DESC);

-- CreateIndex
CREATE INDEX "game_play_history_game_id_idx" ON "game_play_history"("game_id");

-- CreateIndex
CREATE INDEX "game_ratings_player_user_id_idx" ON "game_ratings"("player_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_ratings_game_player_key" ON "game_ratings"("game_id", "player_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "game_ratings_game_visitor_key" ON "game_ratings"("game_id", "visitor_hash");

-- CreateIndex
CREATE INDEX "game_progress_game_id_idx" ON "game_progress"("game_id");

-- CreateIndex
CREATE INDEX "games_search_vector_idx" ON "games" USING GIN ("search_vector");

-- CreateIndex
CREATE INDEX "games_title_trgm_idx" ON "games" USING GIN ("title" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_games" ADD CONSTRAINT "collection_games_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_games" ADD CONSTRAINT "collection_games_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_section_games" ADD CONSTRAINT "homepage_section_games_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "homepage_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_section_games" ADD CONSTRAINT "homepage_section_games_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_sessions" ADD CONSTRAINT "player_sessions_player_user_id_fkey" FOREIGN KEY ("player_user_id") REFERENCES "player_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_auth_tokens" ADD CONSTRAINT "player_auth_tokens_player_user_id_fkey" FOREIGN KEY ("player_user_id") REFERENCES "player_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_favorites" ADD CONSTRAINT "game_favorites_player_user_id_fkey" FOREIGN KEY ("player_user_id") REFERENCES "player_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_favorites" ADD CONSTRAINT "game_favorites_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_play_history" ADD CONSTRAINT "game_play_history_player_user_id_fkey" FOREIGN KEY ("player_user_id") REFERENCES "player_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_play_history" ADD CONSTRAINT "game_play_history_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_ratings" ADD CONSTRAINT "game_ratings_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_ratings" ADD CONSTRAINT "game_ratings_player_user_id_fkey" FOREIGN KEY ("player_user_id") REFERENCES "player_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_progress" ADD CONSTRAINT "game_progress_player_user_id_fkey" FOREIGN KEY ("player_user_id") REFERENCES "player_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_progress" ADD CONSTRAINT "game_progress_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Added by hand (kyp/backend/database-design.md section 13): checks Prisma cannot express. ──────────────

-- Slugs follow the slug rule (kyp/api-design.md section 3), as for games, categories and tags.
ALTER TABLE "collections" ADD CONSTRAINT "collections_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);

-- A published collection has its publication time.
ALTER TABLE "collections" ADD CONSTRAINT "collections_published_has_time_check"
  CHECK ("status" <> 'PUBLISHED' OR "published_at" IS NOT NULL);

-- Player emails are stored lowercase, as admin emails (BE-0008).
ALTER TABLE "player_users" ADD CONSTRAINT "player_users_email_lowercase_check" CHECK ("email" = lower("email"));

-- Section keys are short lowercase names.
ALTER TABLE "homepage_sections" ADD CONSTRAINT "homepage_sections_key_format_check"
  CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("key") <= 60);

-- A vote is a like or a dislike, from exactly one voter: a player or an anonymous visitor.
ALTER TABLE "game_ratings" ADD CONSTRAINT "game_ratings_value_check" CHECK ("value" IN (1, -1));
ALTER TABLE "game_ratings" ADD CONSTRAINT "game_ratings_one_voter_check"
  CHECK (num_nonnulls("player_user_id", "visitor_hash") = 1);

ALTER TABLE "game_play_history" ADD CONSTRAINT "game_play_history_play_count_check" CHECK ("play_count" >= 1);
ALTER TABLE "game_progress" ADD CONSTRAINT "game_progress_size_bytes_check" CHECK ("size_bytes" >= 0);
ALTER TABLE "collection_games" ADD CONSTRAINT "collection_games_sort_order_check" CHECK ("sort_order" >= 0);
ALTER TABLE "homepage_section_games" ADD CONSTRAINT "homepage_section_games_sort_order_check"
  CHECK ("sort_order" >= 0);

-- ── Search keywords (kyp/backend/database-design.md section 12) ────────────────────────────────────────────
-- `games.search_keywords` holds the names of a game's tags and categories, so `search_vector` can match them.
-- Triggers keep it current on every path that changes them (the game editor, bulk actions, merges, renames,
-- deletes), so no service has to remember. The app never writes the column.

CREATE FUNCTION "refresh_games_search_keywords"(game_ids uuid[]) RETURNS void
LANGUAGE sql AS $$
  UPDATE "games" AS g
     SET "search_keywords" = fresh.keywords
    FROM (
      SELECT ids.id,
             coalesce((
               SELECT string_agg(names.name, ' ' ORDER BY names.name)
                 FROM (
                   SELECT t."name" FROM "game_tags" AS gt JOIN "tags" AS t ON t."id" = gt."tag_id"
                    WHERE gt."game_id" = ids.id AND t."deleted_at" IS NULL
                   UNION ALL
                   SELECT c."name" FROM "game_categories" AS gc JOIN "categories" AS c ON c."id" = gc."category_id"
                    WHERE gc."game_id" = ids.id AND c."deleted_at" IS NULL
                 ) AS names
             ), '') AS keywords
        FROM unnest(game_ids) AS ids(id)
    ) AS fresh
   WHERE g."id" = fresh.id
     AND g."search_keywords" IS DISTINCT FROM fresh.keywords;
$$;

-- A game's tag or category links were added or removed: once per statement, for the games it touched.
CREATE FUNCTION "game_links_refresh_search_keywords"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM "refresh_games_search_keywords"(ARRAY(SELECT DISTINCT "game_id" FROM old_rows));
  ELSE
    PERFORM "refresh_games_search_keywords"(ARRAY(SELECT DISTINCT "game_id" FROM new_rows));
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "game_tags_inserted_search_keywords" AFTER INSERT ON "game_tags"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "game_links_refresh_search_keywords"();
CREATE TRIGGER "game_tags_deleted_search_keywords" AFTER DELETE ON "game_tags"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "game_links_refresh_search_keywords"();
CREATE TRIGGER "game_categories_inserted_search_keywords" AFTER INSERT ON "game_categories"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "game_links_refresh_search_keywords"();
CREATE TRIGGER "game_categories_deleted_search_keywords" AFTER DELETE ON "game_categories"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "game_links_refresh_search_keywords"();

-- A tag or category was renamed or (soft-)deleted: its games get their keywords again.
CREATE FUNCTION "tag_refresh_search_keywords"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "refresh_games_search_keywords"(ARRAY(SELECT "game_id" FROM "game_tags" WHERE "tag_id" = NEW."id"));
  RETURN NULL;
END;
$$;

CREATE FUNCTION "category_refresh_search_keywords"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "refresh_games_search_keywords"(
    ARRAY(SELECT "game_id" FROM "game_categories" WHERE "category_id" = NEW."id"));
  RETURN NULL;
END;
$$;

CREATE TRIGGER "tags_renamed_search_keywords" AFTER UPDATE OF "name", "deleted_at" ON "tags"
  FOR EACH ROW WHEN (OLD."name" IS DISTINCT FROM NEW."name" OR OLD."deleted_at" IS DISTINCT FROM NEW."deleted_at")
  EXECUTE FUNCTION "tag_refresh_search_keywords"();
CREATE TRIGGER "categories_renamed_search_keywords" AFTER UPDATE OF "name", "deleted_at" ON "categories"
  FOR EACH ROW WHEN (OLD."name" IS DISTINCT FROM NEW."name" OR OLD."deleted_at" IS DISTINCT FROM NEW."deleted_at")
  EXECUTE FUNCTION "category_refresh_search_keywords"();

-- The games that exist already get their keywords now.
SELECT "refresh_games_search_keywords"(ARRAY(SELECT "id" FROM "games"));
