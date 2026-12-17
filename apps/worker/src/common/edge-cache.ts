/**
 * The worker's call to Cloudflare's cache purge (P8-PL-05, kyp/deployment.md section 5): after an emergency
 * disable, `disable-game-origin` removes every copy of the game's files the edge holds, so no visitor gets a
 * cached page of a game that was switched off.
 *
 * It purges by host name (`{gameKey}.{GAME_DOMAIN}`), which every Cloudflare plan allows, so the job needs
 * to know no file names. The token is limited to "Cache Purge" on the one zone (infrastructure/cloudflare).
 *
 * - Cloudflare could not be reached, timed out, answered `5xx` or `429` (purges are rate limited):
 *   `EdgeCacheUnavailableError`, and the job is retried.
 * - Cloudflare refused the call (another `4xx`, or `success: false`: a wrong token or zone):
 *   `EdgeCacheRefusedError`. Sending it again cannot help.
 */
import { z } from 'zod';

export interface EdgeCacheOptions {
  /** `CLOUDFLARE_API_URL`: `https://api.cloudflare.com/client/v4`; a stand-in in tests. */
  apiUrl: string;
  /** `CLOUDFLARE_ZONE_ID`: the zone that holds the game hosts. */
  zoneId: string;
  /** `CLOUDFLARE_PURGE_TOKEN`: an API token with only "Zone → Cache Purge" on that zone. */
  token: string;
  /** The game hosts' parent domain (`GAME_DOMAIN`), for example `play.zappyo.games`. */
  gameDomain: string;
  timeoutMs?: number;
}

export interface EdgeCache {
  /** Removes everything the edge holds for the game's host. Answers with the host it purged. */
  purgeGame(gameKey: string, signal: AbortSignal): Promise<{ host: string }>;
}

/** Worth trying again later. */
export class EdgeCacheUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EdgeCacheUnavailableError';
  }
}

/** Not worth trying again: the same call will be refused again. */
export class EdgeCacheRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EdgeCacheRefusedError';
  }
}

const DEFAULT_TIMEOUT_MS = 15_000;

/** Cloudflare's answer envelope; only `success` and the error codes and messages are read. */
const PurgeAnswerSchema = z.object({
  success: z.boolean(),
  errors: z
    .array(z.object({ code: z.number().optional(), message: z.string().optional() }))
    .optional(),
});

/** `play.zappyo.games:8443` → `play.zappyo.games`: a purge names hosts, never ports. */
function hostWithoutPort(domain: string): string {
  return domain.replace(/:\d+$/, '');
}

function errorsOf(answer: z.infer<typeof PurgeAnswerSchema> | null): string {
  const errors = answer?.errors ?? [];
  if (errors.length === 0) {
    return 'no reason given';
  }
  return errors
    .map((error) => `${String(error.code ?? '?')} ${error.message ?? ''}`.trim())
    .join('; ')
    .slice(0, 300);
}

export function createEdgeCache({
  apiUrl,
  zoneId,
  token,
  gameDomain,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: EdgeCacheOptions): EdgeCache {
  const endpoint = `${apiUrl.replace(/\/+$/, '')}/zones/${encodeURIComponent(zoneId)}/purge_cache`;
  return {
    async purgeGame(gameKey, signal) {
      const host = `${gameKey}.${hostWithoutPort(gameDomain)}`;
      let response: Response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify({ hosts: [host] }),
          redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
        });
      } catch (error) {
        throw new EdgeCacheUnavailableError(
          `Cloudflare could not be reached: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      const parsed = PurgeAnswerSchema.safeParse(await response.json().catch(() => null));
      const answer = parsed.success ? parsed.data : null;
      if (response.status >= 500 || response.status === 429) {
        throw new EdgeCacheUnavailableError(
          `Cloudflare answered ${String(response.status)}: ${errorsOf(answer)}.`,
        );
      }
      if (!response.ok || answer?.success === false) {
        throw new EdgeCacheRefusedError(
          `Cloudflare refused the purge (${String(response.status)}): ${errorsOf(answer)}.`,
        );
      }
      if (answer === null) {
        throw new EdgeCacheUnavailableError('Cloudflare’s answer has an unexpected shape.');
      }
      return { host };
    },
  };
}
