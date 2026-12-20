-- Pages and posts get a bin (P8-BE-15, BE-0043). Until now, moving one to the bin deleted its SEO row, its
-- SEO report rows, the menu items that link to it and its revisions (migration 20261216033331), because it
-- could not come back. A page or post in the bin can now be restored, so it keeps what belongs to it: its
-- revisions and its SEO row. What other places hold about it still goes: the menu items that link to a page
-- (a menu may not point at a page that is not there) and the SEO report rows (the next report run rebuilds
-- them). Deleting a row for good keeps the triggers of migration 20261216033331, which delete everything.

DROP TRIGGER "content_pages_soft_deleted_rows_pointing_at" ON "content_pages";
DROP TRIGGER "blog_posts_soft_deleted_rows_pointing_at" ON "blog_posts";

-- Arguments: the item's SEO entity type, its menu link type (or '').
CREATE FUNCTION "item_binned_delete_links_to_it"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "seo_report_items"
    WHERE "entity_type" = TG_ARGV[0]::"seo_entity_type" AND "entity_id" = OLD."id";
  DELETE FROM "navigation_items"
    WHERE "link_type" = NULLIF(TG_ARGV[1], '')::"navigation_link_type" AND "target" = OLD."id"::text;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "content_pages_binned_links_to_it" AFTER UPDATE OF "deleted_at" ON "content_pages"
  FOR EACH ROW WHEN (OLD."deleted_at" IS NULL AND NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION "item_binned_delete_links_to_it"('CONTENT_PAGE', 'PAGE');
CREATE TRIGGER "blog_posts_binned_links_to_it" AFTER UPDATE OF "deleted_at" ON "blog_posts"
  FOR EACH ROW WHEN (OLD."deleted_at" IS NULL AND NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION "item_binned_delete_links_to_it"('BLOG_POST', '');
