-- P3-BE-03: `games_count` on categories and tags counts the games the public sees: published, not in the
-- bin and not disabled (kyp/backend/database-design.md section 5). Until now disabled games were counted;
-- recount every row once with the new rule. The API keeps the counts from here on.
UPDATE "categories" c SET "games_count" = (
  SELECT count(*) FROM "game_categories" gc JOIN "games" g ON g."id" = gc."game_id"
  WHERE gc."category_id" = c."id" AND g."status" = 'PUBLISHED' AND g."deleted_at" IS NULL
    AND NOT g."is_disabled"
);

UPDATE "tags" t SET "games_count" = (
  SELECT count(*) FROM "game_tags" gt JOIN "games" g ON g."id" = gt."game_id"
  WHERE gt."tag_id" = t."id" AND g."status" = 'PUBLISHED' AND g."deleted_at" IS NULL
    AND NOT g."is_disabled"
);
