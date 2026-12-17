-- Indexes found missing by the query review on the large catalogue (P8-BE-06, decision BE-0042,
-- kyp/backend/performance.md). Each lets a short list walk an index instead of sorting every game or build.
-- Plain CREATE INDEX: the tables are small at launch, so the write lock lasts milliseconds.

-- The homepage's "Most played" section: published games by plays, first nine.
CREATE INDEX "games_status_plays_count_idx" ON "games"("status", "plays_count" DESC);

-- The public "Top rated" order (`sort=rated`): most liked first, then fewest dislikes.
CREATE INDEX "games_status_likes_count_dislikes_count_idx" ON "games"("status", "likes_count" DESC, "dislikes_count");

-- The admin dashboard's newest builds.
CREATE INDEX "game_builds_created_at_id_idx" ON "game_builds"("created_at" DESC, "id" DESC);
