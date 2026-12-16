/**
 * A stand-in for the API's two internal checks (`/internal/game-origin-check`, `/internal/preview-check`),
 * following the contract in infrastructure/proxy/README.md. The real ones come with P2-BE-19; this one
 * lets the proxy be tested on its own, and records every call it gets.
 */
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';

export interface CheckCall {
  path: string;
  headers: IncomingHttpHeaders;
}

export interface PreviewGrant {
  /** The preview host's key: a game key, or a submission's preview key. */
  gameKey: string;
  buildId: string;
  expired?: boolean;
  /**
   * The folder the check names in `X-Zappyo-Preview-Prefix`. Default: the game build's
   * `games/{gameKey}/builds/{buildId}`; `null` sends no header (an API that predates the header).
   */
  prefix?: string | null;
}

export interface CheckServiceRules {
  secret: string;
  /** Game keys whose pages may not be served (an emergency-disabled game). */
  disabledGames: Set<string>;
  /** Game keys for which the check itself breaks (answers 500). */
  brokenGames: Set<string>;
  /** Game keys with cross-origin isolation on. */
  isolatedGames: Set<string>;
  /** Preview tokens and what each one opens. */
  previewTokens: Map<string, PreviewGrant>;
}

export const GAME_PAGE_CSP = "default-src 'self'; frame-ancestors http://localhost:3000";
export const GAME_PAGE_PERMISSIONS = 'camera=(), microphone=(), geolocation=()';

export interface CheckService {
  port: number;
  calls: CheckCall[];
  close(): Promise<void>;
}

function header(headers: IncomingHttpHeaders, name: string): string {
  const value = headers[name];
  return typeof value === 'string' ? value : '';
}

export async function startCheckService(rules: CheckServiceRules): Promise<CheckService> {
  const calls: CheckCall[] = [];
  const server: Server = createServer((request, response) => {
    const path = request.url ?? '';
    calls.push({ path, headers: request.headers });
    const gameKey = header(request.headers, 'x-zappyo-game-key');
    const buildId = header(request.headers, 'x-zappyo-build-id');

    if (header(request.headers, 'x-internal-secret') !== rules.secret) {
      response.writeHead(403).end();
      return;
    }
    if (rules.brokenGames.has(gameKey)) {
      response.writeHead(500).end();
      return;
    }
    let previewPrefix: string | null = null;
    if (path === '/internal/preview-check') {
      const grant = rules.previewTokens.get(header(request.headers, 'x-zappyo-preview-token'));
      const allowed =
        grant !== undefined &&
        grant.expired !== true &&
        grant.gameKey === gameKey &&
        grant.buildId === buildId;
      if (!allowed) {
        response.writeHead(403).end();
        return;
      }
      previewPrefix =
        grant.prefix === undefined ? `games/${gameKey}/builds/${buildId}` : grant.prefix;
    } else if (path === '/internal/game-origin-check') {
      if (rules.disabledGames.has(gameKey)) {
        response.writeHead(403).end();
        return;
      }
    } else {
      response.writeHead(404).end();
      return;
    }
    response
      .writeHead(204, {
        'X-Zappyo-Content-Security-Policy': GAME_PAGE_CSP,
        'X-Zappyo-Permissions-Policy': GAME_PAGE_PERMISSIONS,
        ...(rules.isolatedGames.has(gameKey) ? { 'X-Zappyo-Cross-Origin-Isolation': 'on' } : {}),
        ...(previewPrefix === null ? {} : { 'X-Zappyo-Preview-Prefix': previewPrefix }),
      })
      .end();
  });
  // The proxy runs in a container, so the stub listens on every interface, not only loopback.
  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('The check service has no TCP port.');
  }
  return {
    port: address.port,
    calls,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
