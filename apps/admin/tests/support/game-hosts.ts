/**
 * The game hosts the panel's previews frame (kyp/backend/game-pipeline.md section 11). Their names come from
 * `GAME_DOMAIN` and `GAME_DOMAIN_PROTOCOL`, the variables the API makes the game addresses from:
 * `http://….games.localhost:8080` from the root .env, `https://….play.zappyo.localhost` on the release stack
 * (decision 0034).
 */
import { requiredEnv } from './test-env';

/** The game hosts' domain with its port, if any (`games.localhost:8080`, `play.zappyo.localhost`). */
function gameDomain(): string {
  return requiredEnv('GAME_DOMAIN');
}

/** `http` from the root .env, `https` on the release stack. */
function gameProtocol(): string {
  return requiredEnv('GAME_DOMAIN_PROTOCOL');
}

/** Whether a request goes to a game host (any port). */
export function isGameHost(url: URL): boolean {
  const hostname = gameDomain().replace(/:\d+$/, '');
  return url.hostname.endsWith(`.${hostname}`);
}

/** The `frame-src` source of the preview pages: every game host, `http://*.games.localhost:8080`. */
export function gameHostsSource(): string {
  return `${gameProtocol()}://*.${gameDomain()}`;
}

function escapeForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The address a preview frame loads: the preview host of `gameKey` (any key when left out), then the
 * build's path and its `index.html`.
 */
export function previewAddressPattern(gameKey?: string): RegExp {
  const host = `preview-${gameKey === undefined ? '[a-z0-9]+' : escapeForPattern(gameKey)}`;
  return new RegExp(
    `^${escapeForPattern(gameProtocol())}://${host}\\.${escapeForPattern(gameDomain())}/[^/]+/[^/]+/index\\.html`,
  );
}
