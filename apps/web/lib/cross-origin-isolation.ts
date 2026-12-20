/**
 * Cross-origin isolated game pages (P8-FE-12, kyp/frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md).
 * A game whose "Cross-origin isolation" is on can only share memory between threads when every document
 * around it is isolated, the website's game page included. So `proxy.ts` sends that page, and no other page,
 * `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, and tells the
 * page render through a request header, which turns off the ads there.
 *
 * The proxy runs for every page, so it never asks the API on its own: it reads a game's switch through a
 * small per-game cache (`createGameIsolationSource`). Kept free of server-only imports, like
 * `security-headers.ts`.
 */
import { matchPublicPath, SLUG_PATTERN, type GamePlay } from '@zappyo/validation';

/** The headers of an isolated game page. `require-corp` is the one value every browser engine knows. */
export const ISOLATED_PAGE_HEADERS: Readonly<Record<string, string>> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/** The request header the proxy hands the page render: `on` for an isolated game page, absent otherwise. */
export const PAGE_ISOLATION_HEADER = 'x-zappyo-page-isolation';
export const PAGE_ISOLATION_ON = 'on';

/** How long the proxy trusts a game's switch it read last. */
export const GAME_ISOLATION_MAX_AGE_MS = 30_000;
/** At most this many games are remembered; the oldest is forgotten first. */
export const GAME_ISOLATION_MAX_GAMES = 1_000;

/**
 * The slug of the game page a path shows (`/games/{slug}`), or `null` for any other page. Only a real slug
 * counts, so nothing else is ever looked up.
 */
export function gamePageSlugOf(pathname: string): string | null {
  const match = matchPublicPath(pathname);
  if (match === null || match.kind !== 'game' || !SLUG_PATTERN.test(match.slug)) {
    return null;
  }
  return match.slug;
}

/**
 * Whether a game's page must be isolated: a game we host with the switch on. An external game's page is
 * never isolated, because the other site's frame would not be allowed on it.
 */
export function needsIsolatedPage(
  play: Pick<GamePlay, 'integrationMethod' | 'isCrossOriginIsolated'>,
): boolean {
  return play.integrationMethod !== 'EXTERNAL_URL' && play.isCrossOriginIsolated;
}

export interface GameIsolationSource {
  /** Whether the game's page is isolated: from memory while fresh, else asked once. */
  readonly isIsolated: (slug: string) => Promise<boolean>;
}

export interface GameIsolationSourceOptions {
  /** Reads one game's switch from the API; `false` for a game the public cannot see. */
  readonly load: (slug: string) => Promise<boolean>;
  readonly maxAgeMs?: number;
  readonly maxGames?: number;
  readonly now?: () => number;
}

/**
 * Keeps each game's switch for `maxAgeMs`, one request at a time per game. When the API cannot be read, the
 * last value is kept (not isolated at first) until the next try, like the other proxy caches
 * (`settings-source.ts`): a page that is not isolated still plays every game that does not need threads.
 */
export function createGameIsolationSource(
  options: GameIsolationSourceOptions,
): GameIsolationSource {
  const now = options.now ?? (() => Date.now());
  const maxAgeMs = options.maxAgeMs ?? GAME_ISOLATION_MAX_AGE_MS;
  const maxGames = options.maxGames ?? GAME_ISOLATION_MAX_GAMES;
  const cached = new Map<string, { value: boolean; readAt: number }>();
  const pending = new Map<string, Promise<boolean>>();

  async function refresh(slug: string): Promise<boolean> {
    let value = cached.get(slug)?.value ?? false;
    try {
      value = await options.load(slug);
    } catch {
      // Keep the last value: the API may be restarting, and the next period asks again.
    }
    cached.delete(slug);
    cached.set(slug, { value, readAt: now() });
    // A Map keeps the order things were added in: the first key is the one read longest ago.
    for (const oldest of cached.keys()) {
      if (cached.size <= maxGames) {
        break;
      }
      cached.delete(oldest);
    }
    pending.delete(slug);
    return value;
  }

  return {
    isIsolated: (slug) => {
      const entry = cached.get(slug);
      if (entry !== undefined && now() - entry.readAt < maxAgeMs) {
        return Promise.resolve(entry.value);
      }
      const running = pending.get(slug) ?? refresh(slug);
      pending.set(slug, running);
      return running;
    },
  };
}
