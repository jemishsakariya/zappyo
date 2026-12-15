/**
 * The one rule of what the public may see of games (decisions BE-0011 and BE-0013): published, not in the
 * bin, not disabled, and something to play (an external address, or an active build that is ready and still
 * has its files). The public game, category and tag reads all use it, as a Prisma filter or as SQL.
 * `toGamePlay` in modules/games applies the same rule to one game it has loaded.
 */
import { sql, type DatabaseClient, type Sql } from '@zappyo/database';

/** Prisma's filter type for games, which `@zappyo/database` does not export by name. */
export type GameWhere = NonNullable<
  NonNullable<Parameters<DatabaseClient['game']['findMany']>[0]>['where']
>;

export const PUBLIC_GAME_WHERE: GameWhere = {
  status: 'PUBLISHED',
  deletedAt: null,
  isDisabled: false,
  OR: [
    { integrationMethod: 'EXTERNAL_URL', externalUrl: { not: null } },
    {
      integrationMethod: { not: 'EXTERNAL_URL' },
      activeBuild: { is: { status: 'READY', filesDeletedAt: null, entryPoint: { not: null } } },
    },
  ],
};

/** The same rule in SQL, for a `games` row named `g`. */
export const PUBLIC_GAME_SQL: Sql = sql`(
  g.status = 'PUBLISHED' AND g.deleted_at IS NULL AND NOT g.is_disabled
  AND (
    (g.integration_method = 'EXTERNAL_URL' AND g.external_url IS NOT NULL)
    OR (g.integration_method <> 'EXTERNAL_URL' AND EXISTS (
      SELECT 1 FROM game_builds b
      WHERE b.id = g.active_build_id AND b.status = 'READY'
        AND b.files_deleted_at IS NULL AND b.entry_point IS NOT NULL
    ))
  )
)`;

/** A category or tag a visitor may see. */
export const VISIBLE_CATALOGUE_WHERE = { isVisible: true, deletedAt: null } as const;
