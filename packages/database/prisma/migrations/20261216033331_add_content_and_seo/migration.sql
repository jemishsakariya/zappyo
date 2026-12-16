-- CreateEnum
CREATE TYPE "seo_entity_type" AS ENUM ('GAME', 'CATEGORY', 'TAG', 'COLLECTION', 'CONTENT_PAGE', 'BLOG_POST', 'STATIC_ROUTE');

-- CreateEnum
CREATE TYPE "seo_report_type" AS ENUM ('MISSING_METADATA', 'BROKEN_LINK');

-- CreateEnum
CREATE TYPE "content_revision_entity_type" AS ENUM ('CONTENT_PAGE', 'BLOG_POST');

-- CreateEnum
CREATE TYPE "faq_scope" AS ENUM ('GLOBAL', 'GAME', 'CATEGORY', 'DEVELOPER');

-- CreateEnum
CREATE TYPE "navigation_location" AS ENUM ('HEADER', 'SIDEBAR', 'FOOTER', 'SOCIAL');

-- CreateEnum
CREATE TYPE "navigation_link_type" AS ENUM ('INTERNAL_PATH', 'CATEGORY', 'PAGE', 'COLLECTION', 'EXTERNAL');

-- AlterTable
ALTER TABLE "games" ADD COLUMN     "is_indexable" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "seo_metadata" (
    "id" UUID NOT NULL,
    "entity_type" "seo_entity_type" NOT NULL,
    "entity_id" UUID,
    "route_key" TEXT,
    "meta_title" TEXT,
    "meta_description" TEXT,
    "canonical_path" TEXT,
    "og_title" TEXT,
    "og_description" TEXT,
    "og_image_media_id" UUID,
    "structured_data_settings" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seo_metadata_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seo_report_items" (
    "id" UUID NOT NULL,
    "report_type" "seo_report_type" NOT NULL,
    "entity_type" "seo_entity_type" NOT NULL,
    "entity_id" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "link_path" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seo_report_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "url_redirects" (
    "id" UUID NOT NULL,
    "from_path" TEXT NOT NULL,
    "to_path" TEXT NOT NULL,
    "status_code" SMALLINT NOT NULL DEFAULT 301,
    "is_automatic" BOOLEAN NOT NULL DEFAULT false,
    "hit_count" BIGINT NOT NULL DEFAULT 0,
    "last_hit_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "url_redirects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_pages" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content_json" JSONB,
    "content_html" TEXT NOT NULL DEFAULT '',
    "status" "content_status" NOT NULL DEFAULT 'DRAFT',
    "template_key" TEXT NOT NULL DEFAULT 'default',
    "show_in_header" BOOLEAN NOT NULL DEFAULT false,
    "show_in_footer" BOOLEAN NOT NULL DEFAULT false,
    "needs_legal_review" BOOLEAN NOT NULL DEFAULT false,
    "is_indexable" BOOLEAN NOT NULL DEFAULT true,
    "published_at" TIMESTAMPTZ(3),
    "scheduled_publish_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "content_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_revisions" (
    "id" UUID NOT NULL,
    "entity_type" "content_revision_entity_type" NOT NULL,
    "entity_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "content_json" JSONB,
    "content_html" TEXT NOT NULL,
    "created_by_admin_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_categories" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blog_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_tags" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blog_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_authors" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bio" TEXT NOT NULL DEFAULT '',
    "avatar_media_id" UUID,
    "admin_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blog_authors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_posts" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL DEFAULT '',
    "content_json" JSONB,
    "content_html" TEXT NOT NULL DEFAULT '',
    "table_of_contents" JSONB NOT NULL DEFAULT '[]',
    "reading_time_minutes" INTEGER NOT NULL DEFAULT 1,
    "featured_media_id" UUID,
    "author_id" UUID,
    "blog_category_id" UUID,
    "status" "content_status" NOT NULL DEFAULT 'DRAFT',
    "is_indexable" BOOLEAN NOT NULL DEFAULT true,
    "published_at" TIMESTAMPTZ(3),
    "scheduled_publish_at" TIMESTAMPTZ(3),
    -- Changed by hand: a stored generated column, as on games (kyp/backend/database-design.md section 12).
    -- Weights: title A, excerpt B, text (tags removed) C.
    "search_vector" tsvector GENERATED ALWAYS AS (
      setweight(to_tsvector('english'::regconfig, "title"), 'A')
      || setweight(to_tsvector('english'::regconfig, "excerpt"), 'B')
      || setweight(to_tsvector('english'::regconfig, regexp_replace("content_html", '<[^>]*>', ' ', 'g')), 'C')
    ) STORED,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "blog_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_post_tags" (
    "blog_post_id" UUID NOT NULL,
    "blog_tag_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blog_post_tags_pkey" PRIMARY KEY ("blog_post_id","blog_tag_id")
);

-- CreateTable
CREATE TABLE "blog_post_related" (
    "blog_post_id" UUID NOT NULL,
    "related_post_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "blog_post_related_pkey" PRIMARY KEY ("blog_post_id","related_post_id")
);

-- CreateTable
CREATE TABLE "faq_groups" (
    "id" UUID NOT NULL,
    "scope" "faq_scope" NOT NULL,
    "game_id" UUID,
    "category_id" UUID,
    "title" TEXT NOT NULL,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "faq_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "faqs" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "answer_html" TEXT NOT NULL,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "faqs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "navigation_menus" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "location" "navigation_location" NOT NULL,
    "title" TEXT NOT NULL,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "navigation_menus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "navigation_items" (
    "id" UUID NOT NULL,
    "menu_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "link_type" "navigation_link_type" NOT NULL,
    "target" TEXT NOT NULL,
    "icon" TEXT,
    "opens_new_tab" BOOLEAN NOT NULL DEFAULT false,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "navigation_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "seo_metadata_og_image_media_id_idx" ON "seo_metadata"("og_image_media_id");

-- CreateIndex
CREATE UNIQUE INDEX "seo_metadata_entity_type_entity_id_key" ON "seo_metadata"("entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "seo_metadata_entity_type_route_key_key" ON "seo_metadata"("entity_type", "route_key");

-- CreateIndex
CREATE INDEX "seo_report_items_report_type_entity_type_idx" ON "seo_report_items"("report_type", "entity_type");

-- CreateIndex
CREATE UNIQUE INDEX "url_redirects_from_path_key" ON "url_redirects"("from_path");

-- CreateIndex
CREATE INDEX "url_redirects_to_path_idx" ON "url_redirects"("to_path");

-- CreateIndex
CREATE INDEX "content_pages_scheduled_publish_at_idx" ON "content_pages"("scheduled_publish_at") WHERE (status = 'SCHEDULED');

-- CreateIndex
CREATE UNIQUE INDEX "content_pages_slug_key" ON "content_pages"("slug") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "content_revisions_created_by_admin_id_idx" ON "content_revisions"("created_by_admin_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_revisions_entity_type_entity_id_revision_number_key" ON "content_revisions"("entity_type", "entity_id", "revision_number");

-- CreateIndex
CREATE UNIQUE INDEX "blog_categories_slug_key" ON "blog_categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "blog_tags_slug_key" ON "blog_tags"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "blog_authors_slug_key" ON "blog_authors"("slug");

-- CreateIndex
CREATE INDEX "blog_authors_avatar_media_id_idx" ON "blog_authors"("avatar_media_id");

-- CreateIndex
CREATE INDEX "blog_authors_admin_user_id_idx" ON "blog_authors"("admin_user_id");

-- CreateIndex
CREATE INDEX "blog_posts_status_published_at_idx" ON "blog_posts"("status", "published_at" DESC);

-- CreateIndex
CREATE INDEX "blog_posts_blog_category_id_idx" ON "blog_posts"("blog_category_id");

-- CreateIndex
CREATE INDEX "blog_posts_author_id_idx" ON "blog_posts"("author_id");

-- CreateIndex
CREATE INDEX "blog_posts_featured_media_id_idx" ON "blog_posts"("featured_media_id");

-- CreateIndex
CREATE INDEX "blog_posts_scheduled_publish_at_idx" ON "blog_posts"("scheduled_publish_at") WHERE (status = 'SCHEDULED');

-- CreateIndex
CREATE INDEX "blog_posts_search_vector_idx" ON "blog_posts" USING GIN ("search_vector");

-- CreateIndex
CREATE UNIQUE INDEX "blog_posts_slug_key" ON "blog_posts"("slug") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "blog_post_tags_blog_tag_id_idx" ON "blog_post_tags"("blog_tag_id");

-- CreateIndex
CREATE INDEX "blog_post_related_related_post_id_idx" ON "blog_post_related"("related_post_id");

-- CreateIndex
CREATE INDEX "faq_groups_scope_sort_order_idx" ON "faq_groups"("scope", "sort_order");

-- CreateIndex
CREATE INDEX "faq_groups_game_id_idx" ON "faq_groups"("game_id");

-- CreateIndex
CREATE INDEX "faq_groups_category_id_idx" ON "faq_groups"("category_id");

-- CreateIndex
CREATE INDEX "faqs_group_id_sort_order_idx" ON "faqs"("group_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "navigation_menus_key_key" ON "navigation_menus"("key");

-- CreateIndex
CREATE INDEX "navigation_menus_location_sort_order_idx" ON "navigation_menus"("location", "sort_order");

-- CreateIndex
CREATE INDEX "navigation_items_menu_id_sort_order_idx" ON "navigation_items"("menu_id", "sort_order");

-- CreateIndex
CREATE INDEX "navigation_items_link_type_target_idx" ON "navigation_items"("link_type", "target");

-- AddForeignKey
ALTER TABLE "seo_metadata" ADD CONSTRAINT "seo_metadata_og_image_media_id_fkey" FOREIGN KEY ("og_image_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_revisions" ADD CONSTRAINT "content_revisions_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_authors" ADD CONSTRAINT "blog_authors_avatar_media_id_fkey" FOREIGN KEY ("avatar_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_authors" ADD CONSTRAINT "blog_authors_admin_user_id_fkey" FOREIGN KEY ("admin_user_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_featured_media_id_fkey" FOREIGN KEY ("featured_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "blog_authors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_blog_category_id_fkey" FOREIGN KEY ("blog_category_id") REFERENCES "blog_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_post_tags" ADD CONSTRAINT "blog_post_tags_blog_post_id_fkey" FOREIGN KEY ("blog_post_id") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_post_tags" ADD CONSTRAINT "blog_post_tags_blog_tag_id_fkey" FOREIGN KEY ("blog_tag_id") REFERENCES "blog_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_post_related" ADD CONSTRAINT "blog_post_related_blog_post_id_fkey" FOREIGN KEY ("blog_post_id") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blog_post_related" ADD CONSTRAINT "blog_post_related_related_post_id_fkey" FOREIGN KEY ("related_post_id") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faq_groups" ADD CONSTRAINT "faq_groups_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faq_groups" ADD CONSTRAINT "faq_groups_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faqs" ADD CONSTRAINT "faqs_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "faq_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "navigation_items" ADD CONSTRAINT "navigation_items_menu_id_fkey" FOREIGN KEY ("menu_id") REFERENCES "navigation_menus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Added by hand (kyp/backend/database-design.md section 13): checks Prisma cannot express. ──────────────

-- Slugs follow the slug rule (kyp/api-design.md section 3), as for games, categories and tags.
ALTER TABLE "content_pages" ADD CONSTRAINT "content_pages_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);
ALTER TABLE "blog_categories" ADD CONSTRAINT "blog_categories_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);
ALTER TABLE "blog_tags" ADD CONSTRAINT "blog_tags_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);
ALTER TABLE "blog_authors" ADD CONSTRAINT "blog_authors_slug_format_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 80);

-- A published page or post has its publication time; a scheduled one has the time it will publish.
ALTER TABLE "content_pages" ADD CONSTRAINT "content_pages_published_has_time_check"
  CHECK ("status" <> 'PUBLISHED' OR "published_at" IS NOT NULL);
ALTER TABLE "content_pages" ADD CONSTRAINT "content_pages_scheduled_has_time_check"
  CHECK ("status" <> 'SCHEDULED' OR "scheduled_publish_at" IS NOT NULL);
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_published_has_time_check"
  CHECK ("status" <> 'PUBLISHED' OR "published_at" IS NOT NULL);
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_scheduled_has_time_check"
  CHECK ("status" <> 'SCHEDULED' OR "scheduled_publish_at" IS NOT NULL);
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_reading_time_check" CHECK ("reading_time_minutes" >= 1);

-- A post is never related to itself.
ALTER TABLE "blog_post_related" ADD CONSTRAINT "blog_post_related_not_self_check"
  CHECK ("blog_post_id" <> "related_post_id");
ALTER TABLE "blog_post_related" ADD CONSTRAINT "blog_post_related_sort_order_check" CHECK ("sort_order" >= 0);

ALTER TABLE "content_revisions" ADD CONSTRAINT "content_revisions_revision_number_check"
  CHECK ("revision_number" >= 1);

-- A FAQ group's owner matches its scope: a game for GAME, a category for CATEGORY, nothing otherwise.
ALTER TABLE "faq_groups" ADD CONSTRAINT "faq_groups_owner_matches_scope_check"
  CHECK ((("scope" = 'GAME') = ("game_id" IS NOT NULL))
    AND (("scope" = 'CATEGORY') = ("category_id" IS NOT NULL)));

-- Menu keys are short lowercase names, like homepage section keys.
ALTER TABLE "navigation_menus" ADD CONSTRAINT "navigation_menus_key_format_check"
  CHECK ("key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("key") <= 60);

-- A menu item's target fits its link type: a site path, an https URL, or the id of the item it opens.
ALTER TABLE "navigation_items" ADD CONSTRAINT "navigation_items_target_matches_type_check"
  CHECK (CASE "link_type"
    WHEN 'INTERNAL_PATH' THEN "target" ~ '^/'
    WHEN 'EXTERNAL' THEN "target" ~ '^https://'
    ELSE "target" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  END);

-- An SEO row names either an item (by id) or a fixed page (by route key), and its canonical is a site path.
ALTER TABLE "seo_metadata" ADD CONSTRAINT "seo_metadata_owner_matches_type_check"
  CHECK ((("entity_type" = 'STATIC_ROUTE') = ("route_key" IS NOT NULL))
    AND (("entity_type" = 'STATIC_ROUTE') = ("entity_id" IS NULL)));
ALTER TABLE "seo_metadata" ADD CONSTRAINT "seo_metadata_canonical_path_check"
  CHECK ("canonical_path" IS NULL OR "canonical_path" ~ '^/');

-- Redirects go from one site path to another with 301 or 302. A path never points at itself; longer loops
-- and chains are refused by the service (P4-BE-03).
ALTER TABLE "url_redirects" ADD CONSTRAINT "url_redirects_status_code_check" CHECK ("status_code" IN (301, 302));
ALTER TABLE "url_redirects" ADD CONSTRAINT "url_redirects_paths_check"
  CHECK ("from_path" ~ '^/' AND "to_path" ~ '^/' AND "from_path" <> "to_path");
ALTER TABLE "url_redirects" ADD CONSTRAINT "url_redirects_hit_count_check" CHECK ("hit_count" >= 0);

-- ── Rows without a foreign key are deleted with their item (decision 0025, database-design.md section 13) ──
-- SEO rows, SEO report rows, menu items and revisions name their item by id without a foreign key, because
-- one column points at several tables. When the item goes (a game deleted forever; a category, tag,
-- collection, page or post deleted or merged away), these triggers delete the rows that point at it, so no
-- service has to remember. A game moved to the trash keeps its rows, because it can be restored.
CREATE FUNCTION "delete_rows_pointing_at"(
  seo_kind "seo_entity_type",
  link_kind "navigation_link_type",
  revision_kind "content_revision_entity_type",
  item_ids uuid[]
) RETURNS void
LANGUAGE sql AS $$
  DELETE FROM "seo_metadata" WHERE "entity_type" = seo_kind AND "entity_id" = ANY(item_ids);
  DELETE FROM "seo_report_items" WHERE "entity_type" = seo_kind AND "entity_id" = ANY(item_ids);
  DELETE FROM "navigation_items" WHERE "link_type" = link_kind AND "target" = ANY(item_ids::text[]);
  DELETE FROM "content_revisions" WHERE "entity_type" = revision_kind AND "entity_id" = ANY(item_ids);
$$;

-- Arguments: the item's SEO entity type, its menu link type (or ''), its revision entity type (or '').
CREATE FUNCTION "item_removed_delete_rows_pointing_at"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "delete_rows_pointing_at"(
    TG_ARGV[0]::"seo_entity_type",
    NULLIF(TG_ARGV[1], '')::"navigation_link_type",
    NULLIF(TG_ARGV[2], '')::"content_revision_entity_type",
    ARRAY[OLD."id"]);
  RETURN NULL;
END;
$$;

CREATE TRIGGER "games_deleted_rows_pointing_at" AFTER DELETE ON "games"
  FOR EACH ROW EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('GAME', '', '');

CREATE TRIGGER "categories_deleted_rows_pointing_at" AFTER DELETE ON "categories"
  FOR EACH ROW EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('CATEGORY', 'CATEGORY', '');
CREATE TRIGGER "categories_soft_deleted_rows_pointing_at" AFTER UPDATE OF "deleted_at" ON "categories"
  FOR EACH ROW WHEN (OLD."deleted_at" IS NULL AND NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('CATEGORY', 'CATEGORY', '');

CREATE TRIGGER "tags_deleted_rows_pointing_at" AFTER DELETE ON "tags"
  FOR EACH ROW EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('TAG', '', '');
CREATE TRIGGER "tags_soft_deleted_rows_pointing_at" AFTER UPDATE OF "deleted_at" ON "tags"
  FOR EACH ROW WHEN (OLD."deleted_at" IS NULL AND NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('TAG', '', '');

CREATE TRIGGER "collections_deleted_rows_pointing_at" AFTER DELETE ON "collections"
  FOR EACH ROW EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('COLLECTION', 'COLLECTION', '');
CREATE TRIGGER "collections_soft_deleted_rows_pointing_at" AFTER UPDATE OF "deleted_at" ON "collections"
  FOR EACH ROW WHEN (OLD."deleted_at" IS NULL AND NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('COLLECTION', 'COLLECTION', '');

CREATE TRIGGER "content_pages_deleted_rows_pointing_at" AFTER DELETE ON "content_pages"
  FOR EACH ROW EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('CONTENT_PAGE', 'PAGE', 'CONTENT_PAGE');
CREATE TRIGGER "content_pages_soft_deleted_rows_pointing_at" AFTER UPDATE OF "deleted_at" ON "content_pages"
  FOR EACH ROW WHEN (OLD."deleted_at" IS NULL AND NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('CONTENT_PAGE', 'PAGE', 'CONTENT_PAGE');

CREATE TRIGGER "blog_posts_deleted_rows_pointing_at" AFTER DELETE ON "blog_posts"
  FOR EACH ROW EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('BLOG_POST', '', 'BLOG_POST');
CREATE TRIGGER "blog_posts_soft_deleted_rows_pointing_at" AFTER UPDATE OF "deleted_at" ON "blog_posts"
  FOR EACH ROW WHEN (OLD."deleted_at" IS NULL AND NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION "item_removed_delete_rows_pointing_at"('BLOG_POST', '', 'BLOG_POST');
