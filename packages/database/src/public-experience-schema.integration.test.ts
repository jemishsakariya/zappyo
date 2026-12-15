/**
 * P3-BE-01: the Phase 3 tables (kyp/backend/database-design.md sections 3, 5, 6 and 12): votes, players,
 * collections, homepage sections, and the search columns kept current by database triggers. Each test builds
 * its own rows with unique keys, so the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createDatabaseClient, type DatabaseClient } from './client.js';
import { isUniqueConstraintError } from './errors.js';
import { createIsolatedDatabase, type IsolatedDatabase } from './testing/index.js';

let isolated: IsolatedDatabase;
let database: DatabaseClient;

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  database = createDatabaseClient({ url: isolated.url, poolMax: 2 });
});

afterAll(async () => {
  await database.$disconnect();
  await isolated.drop();
});

/** A random suffix of lowercase letters and digits, valid in slugs and game keys. */
function unique(): string {
  return randomBytes(6).toString('hex');
}

async function createGame(title = 'Test game') {
  return database.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title,
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
}

async function createPlayer(email = `player-${unique()}@example.test`) {
  return database.playerUser.create({
    data: { email, passwordHash: 'not-a-real-hash', displayName: 'Player' },
  });
}

/** Wait for a promise to fail and return the error, so the test can look at it. */
async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the database to refuse the change, but it was accepted.');
}

/** Whether the game's search vector matches a web-search query, as `GET /v1/search` will ask. */
async function searchFinds(gameId: string, query: string): Promise<boolean> {
  const rows = await database.$queryRaw<{ found: boolean }[]>`
    SELECT search_vector @@ websearch_to_tsquery('english', ${query}) AS found
      FROM games WHERE id = ${gameId}::uuid`;
  return rows[0]?.found ?? false;
}

async function keywordsOf(gameId: string): Promise<string> {
  const game = await database.game.findUniqueOrThrow({ where: { id: gameId } });
  return game.searchKeywords;
}

describe('votes', () => {
  it('keep one vote per player per game and one per visitor per game', async () => {
    const game = await createGame();
    const player = await createPlayer();
    const visitorHash = unique();

    await database.gameRating.create({
      data: { gameId: game.id, playerUserId: player.id, value: 1 },
    });
    await database.gameRating.create({ data: { gameId: game.id, visitorHash, value: -1 } });

    expect(
      isUniqueConstraintError(
        await failureOf(
          database.gameRating.create({
            data: { gameId: game.id, playerUserId: player.id, value: -1 },
          }),
        ),
      ),
    ).toBe(true);
    expect(
      isUniqueConstraintError(
        await failureOf(
          database.gameRating.create({ data: { gameId: game.id, visitorHash, value: 1 } }),
        ),
      ),
    ).toBe(true);

    // The same voters may vote on another game.
    const other = await createGame();
    await database.gameRating.create({
      data: { gameId: other.id, playerUserId: player.id, value: 1 },
    });
    await database.gameRating.create({ data: { gameId: other.id, visitorHash, value: 1 } });
  });

  it('need exactly one voter column', async () => {
    const game = await createGame();
    const player = await createPlayer();

    const none = await failureOf(
      database.gameRating.create({ data: { gameId: game.id, value: 1 } }),
    );
    expect(String(none)).toContain('game_ratings_one_voter_check');

    const both = await failureOf(
      database.gameRating.create({
        data: { gameId: game.id, playerUserId: player.id, visitorHash: unique(), value: 1 },
      }),
    );
    expect(String(both)).toContain('game_ratings_one_voter_check');
  });

  it('are a like (1) or a dislike (-1) only', async () => {
    const game = await createGame();
    const error = await failureOf(
      database.gameRating.create({ data: { gameId: game.id, visitorHash: unique(), value: 2 } }),
    );
    expect(String(error)).toContain('game_ratings_value_check');
  });
});

describe('players', () => {
  it('have lowercase emails, unique while the account exists', async () => {
    const email = `same-${unique()}@example.test`;
    await createPlayer(email);
    expect(isUniqueConstraintError(await failureOf(createPlayer(email)))).toBe(true);

    const upper = await failureOf(createPlayer(`Upper-${unique()}@example.test`));
    expect(String(upper)).toContain('player_users_email_lowercase_check');
  });

  it('take their sessions, tokens, favorites, history, progress and votes with them when deleted', async () => {
    const game = await createGame();
    const player = await createPlayer();
    const now = new Date();
    await database.playerSession.create({
      data: {
        playerUserId: player.id,
        tokenHash: unique(),
        csrfTokenHash: unique(),
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + 60_000),
      },
    });
    await database.playerAuthToken.create({
      data: {
        playerUserId: player.id,
        purpose: 'EMAIL_VERIFY',
        tokenHash: unique(),
        expiresAt: new Date(now.getTime() + 60_000),
      },
    });
    await database.gameFavorite.create({ data: { playerUserId: player.id, gameId: game.id } });
    await database.gamePlayHistory.create({
      data: { playerUserId: player.id, gameId: game.id, lastPlayedAt: now },
    });
    await database.gameProgress.create({
      data: {
        playerUserId: player.id,
        gameId: game.id,
        data: { level: 3 },
        sizeBytes: 11,
        savedAt: now,
      },
    });
    await database.gameRating.create({
      data: { gameId: game.id, playerUserId: player.id, value: 1 },
    });

    await database.playerUser.delete({ where: { id: player.id } });

    const where = { playerUserId: player.id };
    expect(
      await Promise.all([
        database.playerSession.count({ where }),
        database.playerAuthToken.count({ where }),
        database.gameFavorite.count({ where }),
        database.gamePlayHistory.count({ where }),
        database.gameProgress.count({ where }),
        database.gameRating.count({ where }),
      ]),
    ).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('count each play at least once in their history', async () => {
    const game = await createGame();
    const player = await createPlayer();
    const error = await failureOf(
      database.gamePlayHistory.create({
        data: { playerUserId: player.id, gameId: game.id, lastPlayedAt: new Date(), playCount: 0 },
      }),
    );
    expect(String(error)).toContain('game_play_history_play_count_check');
  });
});

describe('collections and homepage sections', () => {
  it('refuse a duplicate collection slug, and allow it again once the first is soft-deleted', async () => {
    const slug = `collection-${unique()}`;
    const first = await database.collection.create({ data: { slug, title: 'Racing' } });
    expect(
      isUniqueConstraintError(
        await failureOf(database.collection.create({ data: { slug, title: 'Racing again' } })),
      ),
    ).toBe(true);

    await database.collection.update({ where: { id: first.id }, data: { deletedAt: new Date() } });
    await expect(
      database.collection.create({ data: { slug, title: 'Racing' } }),
    ).resolves.toMatchObject({
      slug,
    });
  });

  it('refuse a published collection without its publication time', async () => {
    const error = await failureOf(
      database.collection.create({
        data: { slug: `collection-${unique()}`, title: 'Puzzles', status: 'PUBLISHED' },
      }),
    );
    expect(String(error)).toContain('collections_published_has_time_check');
  });

  it('lose a game from their lists when the game is deleted forever', async () => {
    const game = await createGame();
    const collection = await database.collection.create({
      data: { slug: `collection-${unique()}`, title: 'Picks' },
    });
    const section = await database.homepageSection.create({
      data: { key: `picks-${unique()}`, title: 'Picks', type: 'MANUAL' },
    });
    await database.collectionGame.create({
      data: { collectionId: collection.id, gameId: game.id, sortOrder: 0 },
    });
    await database.homepageSectionGame.create({
      data: { sectionId: section.id, gameId: game.id, sortOrder: 0 },
    });

    await database.game.delete({ where: { id: game.id } });

    expect(await database.collectionGame.count({ where: { collectionId: collection.id } })).toBe(0);
    expect(await database.homepageSectionGame.count({ where: { sectionId: section.id } })).toBe(0);
  });

  it('keep a media asset from being deleted while it is a collection cover', async () => {
    const asset = await database.mediaAsset.create({
      data: {
        kind: 'IMAGE',
        storagePrefix: `media/${unique()}/`,
        originalFileName: 'cover.png',
        mimeType: 'image/png',
        sizeBytes: 1,
        checksumSha256: unique(),
      },
    });
    await database.collection.create({
      data: { slug: `collection-${unique()}`, title: 'Covered', coverMediaId: asset.id },
    });
    const error = await failureOf(database.mediaAsset.delete({ where: { id: asset.id } }));
    expect(String(error)).toMatch(/foreign key|collections_cover_media_id_fkey/iu);
  });
});

describe('search columns', () => {
  it('follow the title, the short description and the long description', async () => {
    const game = await createGame('Turbo Racer');
    expect(await searchFinds(game.id, 'turbo')).toBe(true);
    // English stemming: a plural finds the singular in the title.
    expect(await searchFinds(game.id, 'racers')).toBe(true);

    await database.game.update({
      where: { id: game.id },
      data: {
        title: 'Moon Lander',
        shortDescription: 'Land softly on the crater.',
        longDescriptionHtml: '<p>Watch your <strong>fuel</strong> gauge.</p>',
      },
    });
    expect(await searchFinds(game.id, 'turbo')).toBe(false);
    expect(await searchFinds(game.id, 'lander')).toBe(true);
    expect(await searchFinds(game.id, 'crater')).toBe(true);
    expect(await searchFinds(game.id, 'fuel')).toBe(true);
    // Markup is not searchable text.
    expect(await searchFinds(game.id, 'strong')).toBe(false);
  });

  it('follow the game’s tags: added, renamed, deleted and removed', async () => {
    const game = await createGame('Plain Title');
    const tag = await database.tag.create({ data: { slug: `tag-${unique()}`, name: 'Zombies' } });

    await database.gameTag.create({ data: { gameId: game.id, tagId: tag.id } });
    expect(await keywordsOf(game.id)).toBe('Zombies');
    expect(await searchFinds(game.id, 'zombies')).toBe(true);

    await database.tag.update({ where: { id: tag.id }, data: { name: 'Pirates' } });
    expect(await searchFinds(game.id, 'zombies')).toBe(false);
    expect(await searchFinds(game.id, 'pirates')).toBe(true);

    await database.tag.update({ where: { id: tag.id }, data: { deletedAt: new Date() } });
    expect(await searchFinds(game.id, 'pirates')).toBe(false);

    await database.tag.update({ where: { id: tag.id }, data: { deletedAt: null } });
    expect(await searchFinds(game.id, 'pirates')).toBe(true);
    await database.gameTag.delete({ where: { gameId_tagId: { gameId: game.id, tagId: tag.id } } });
    expect(await keywordsOf(game.id)).toBe('');
    expect(await searchFinds(game.id, 'pirates')).toBe(false);
  });

  it('follow the game’s categories, and list tag and category names together', async () => {
    const game = await createGame('Plain Title');
    const category = await database.category.create({
      data: { slug: `category-${unique()}`, name: 'Puzzle' },
    });
    const tag = await database.tag.create({ data: { slug: `tag-${unique()}`, name: 'Blocks' } });

    await database.gameCategory.create({ data: { gameId: game.id, categoryId: category.id } });
    await database.gameTag.create({ data: { gameId: game.id, tagId: tag.id } });
    expect(await keywordsOf(game.id)).toBe('Blocks Puzzle');
    expect(await searchFinds(game.id, 'puzzle blocks')).toBe(true);

    await database.category.update({ where: { id: category.id }, data: { name: 'Strategy' } });
    expect(await searchFinds(game.id, 'puzzle')).toBe(false);
    expect(await searchFinds(game.id, 'strategy')).toBe(true);

    await database.gameCategory.deleteMany({ where: { gameId: game.id } });
    expect(await keywordsOf(game.id)).toBe('Blocks');
  });

  it('change one game’s keywords per statement when many links change at once', async () => {
    const tag = await database.tag.create({ data: { slug: `tag-${unique()}`, name: 'Arcade' } });
    const games = await Promise.all([createGame(), createGame(), createGame()]);
    await database.gameTag.createMany({
      data: games.map((game) => ({ gameId: game.id, tagId: tag.id })),
    });
    for (const game of games) {
      expect(await keywordsOf(game.id)).toBe('Arcade');
    }
    await database.gameTag.deleteMany({ where: { tagId: tag.id } });
    for (const game of games) {
      expect(await keywordsOf(game.id)).toBe('');
    }
  });

  it('are served by the GIN and trigram indexes', async () => {
    const indexes = await database.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes
       WHERE tablename = 'games' AND indexname IN ('games_search_vector_idx', 'games_title_trgm_idx')
       ORDER BY indexname`;
    expect(indexes.map((index) => index.indexname)).toEqual([
      'games_search_vector_idx',
      'games_title_trgm_idx',
    ]);
    expect(indexes[1]?.indexdef).toContain('gin_trgm_ops');
  });
});
