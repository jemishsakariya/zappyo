/**
 * Turns a playable game into the attributes of its iframe (kyp/frontend/game-player.md sections 5 and 6).
 * Every game frame on the website and in the admin preview gets its attributes from here, so the sandbox
 * and permission rules live in one tested place.
 */
import {
  GAME_BASE_FEATURES,
  GAME_EXTRA_SANDBOX_FLAGS,
  GAME_KEY_PATTERN,
  GAME_PERMISSION_FEATURES,
  GAME_PERMISSIONS,
  type GameOrientation,
  type GamePermission,
  type GameSandboxFlag,
} from '@zappyo/validation';

/** The fields of a playable game the frame depends on. */
export interface FrameGame {
  readonly title: string;
  /** The game's permanent host-name key (decision 0013). */
  readonly gameKey: string;
  readonly buildId: string;
  /** The start file, relative to the build folder, for example `index.html` or `game/index.html`. */
  readonly entryPoint: string;
  readonly orientation: GameOrientation;
  readonly isFullscreenAllowed: boolean;
  readonly permissions: readonly GamePermission[];
  readonly sandboxFlags: readonly GameSandboxFlag[];
  readonly isCrossOriginIsolated: boolean;
  /** Added to the entry URL's query string (the runtime configuration's runtime parameters). */
  readonly runtimeParameters: Readonly<Record<string, string>>;
}

/** Where games are hosted, from the website's configuration. */
export interface FrameHosting {
  /** `GAME_DOMAIN`: `play.zappyo.games` in production, `games.localhost:8080` locally. */
  readonly gameDomain: string | undefined;
  /** `GAME_DOMAIN_PROTOCOL`: `https` in production, `http` locally. */
  readonly protocol: 'http' | 'https';
  /** The origin of the page that holds the frame (the website or the admin panel). */
  readonly siteOrigin: string;
}

/** The fields of an external game (Method C) the frame depends on: its URL instead of a build. */
export interface ExternalFrameGame extends Omit<
  FrameGame,
  'gameKey' | 'buildId' | 'entryPoint' | 'runtimeParameters'
> {
  /** The game's page on a trusted external site, checked by the API when it was saved. */
  readonly externalUrl: string;
}

/** Everything the player needs to create the iframe. */
export interface FrameSpec {
  readonly src: string;
  readonly title: string;
  readonly sandbox: string;
  readonly allow: string;
  readonly referrerPolicy: 'strict-origin-when-cross-origin';
}

/** Given to every game: scripts, its own storage on its own origin, and mouse-look. */
export const BASE_SANDBOX_TOKENS = [
  'allow-scripts',
  'allow-same-origin',
  'allow-pointer-lock',
] as const;

export type FrameBuildErrorCode =
  | 'missing-game-domain'
  | 'invalid-game-domain'
  | 'invalid-game-key'
  | 'invalid-build-id'
  | 'invalid-entry-point'
  | 'invalid-external-url'
  | 'invalid-preview-source'
  | 'same-host-as-site'
  | 'not-hosted'
  | 'not-external';

/** The frame cannot be built safely. A configuration or data bug: the player shows its error state. */
export class FrameBuildError extends Error {
  readonly code: FrameBuildErrorCode;

  constructor(code: FrameBuildErrorCode, message: string) {
    super(message);
    this.name = 'FrameBuildError';
    this.code = code;
  }
}

/** The rule the API and the worker apply to `GAME_DOMAIN` (packages/storage config). */
const GAME_DOMAIN_PATTERN = /^[a-z0-9.-]+(:\d{1,5})?$/;
const BUILD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** What `RelativeFilePathSchema` refuses in a stored path: back slashes and control characters. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what this refuses.
const UNSAFE_PATH_CHARACTERS = /[\\\u0000-\u001f\u007f]/;

/**
 * The entry point as URL path segments, or an error when it could leave the build folder. The rule is the
 * pipeline's (`RelativeFilePathSchema`). Each segment is percent-encoded, so `?`, `#` and `%` in a file
 * name stay part of the name.
 */
function entryPathOf(entryPoint: string): string {
  const segments = entryPoint.split('/');
  // An empty entry point is one empty segment, so the segment rule refuses it too.
  const isSafe =
    !UNSAFE_PATH_CHARACTERS.test(entryPoint) &&
    segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
  if (!isSafe) {
    throw new FrameBuildError(
      'invalid-entry-point',
      'The entry point must be a relative path inside the build folder.',
    );
  }
  return segments.map((segment) => encodeURIComponent(segment)).join('/');
}

/** `GAME_DOMAIN`, the game key and the build id, checked: the parts every hosted game URL is made of. */
function checkedGameDomain(game: FrameGame, hosting: FrameHosting): string {
  const gameDomain = hosting.gameDomain?.trim() ?? '';
  if (gameDomain === '') {
    throw new FrameBuildError('missing-game-domain', 'GAME_DOMAIN is not configured.');
  }
  if (!GAME_DOMAIN_PATTERN.test(gameDomain)) {
    throw new FrameBuildError('invalid-game-domain', 'GAME_DOMAIN is not a lowercase host name.');
  }
  if (!GAME_KEY_PATTERN.test(game.gameKey)) {
    throw new FrameBuildError('invalid-game-key', 'The game key is not a valid host name.');
  }
  if (!BUILD_ID_PATTERN.test(game.buildId)) {
    throw new FrameBuildError('invalid-build-id', 'The build id is not a UUID.');
  }
  return gameDomain;
}

/** Adds the runtime parameters as the query string, each name and value encoded. */
function addRuntimeParameters(url: URL, game: FrameGame): void {
  for (const [name, value] of Object.entries(game.runtimeParameters)) {
    url.searchParams.append(name, value);
  }
}

/**
 * The game's URL: `{protocol}://{gameKey}.{GAME_DOMAIN}/{buildId}/{entryPoint}`, with the runtime
 * parameters as its query string, each name and value encoded.
 */
export function buildGameUrl(game: FrameGame, hosting: FrameHosting): URL {
  const gameDomain = checkedGameDomain(game, hosting);
  const url = new URL(
    `${hosting.protocol}://${game.gameKey}.${gameDomain}/${game.buildId}/${entryPathOf(game.entryPoint)}`,
  );
  addRuntimeParameters(url, game);
  refuseSiteHost(url, hosting);
  return url;
}

/** The characters of a preview token, the first part of a preview path (packages/storage `gamePreview`). */
const PREVIEW_TOKEN_PATTERN = /^[A-Za-z0-9_~.-]{16,1024}$/;

/**
 * A private preview's URL (P2-BE-19, decision BE-0007): the address the API gave the admin panel,
 * `{protocol}://preview-{gameKey}.{GAME_DOMAIN}/{token}/{buildId}/{entryPoint}`, with the runtime
 * parameters added as for public play. Anything else is refused: another host, protocol or port, a user
 * name, a query or fragment, a token with other characters, another build or another entry point. The
 * token is the only part the player does not build itself.
 */
export function buildPreviewUrl(
  game: FrameGame,
  previewSource: string,
  hosting: FrameHosting,
): URL {
  const gameDomain = checkedGameDomain(game, hosting);
  const expected = new URL(
    `${hosting.protocol}://preview-${game.gameKey}.${gameDomain}/${game.buildId}/${entryPathOf(game.entryPoint)}`,
  );
  let url: URL | null = null;
  try {
    // Not `URL.parse`: Safari before 18 does not have it.
    url = new URL(previewSource);
  } catch {
    // Left null: refused below.
  }
  const [, token = '', ...rest] = url?.pathname.split('/') ?? [];
  const isPreviewOfThisBuild =
    url !== null &&
    url.origin === expected.origin &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === '' &&
    PREVIEW_TOKEN_PATTERN.test(token) &&
    `/${rest.join('/')}` === expected.pathname;
  if (url === null || !isPreviewOfThisBuild) {
    throw new FrameBuildError(
      'invalid-preview-source',
      "A preview must be this build's entry page on the game's preview host.",
    );
  }
  addRuntimeParameters(url, game);
  refuseSiteHost(url, hosting);
  return url;
}

/** A game with `allow-same-origin` on the site's own host could read the site's storage and act as it. */
function refuseSiteHost(url: URL, hosting: Pick<FrameHosting, 'siteOrigin'>): void {
  if (url.hostname === new URL(hosting.siteOrigin).hostname) {
    throw new FrameBuildError(
      'same-host-as-site',
      'A game must never be served from the host of the page that frames it.',
    );
  }
}

/**
 * An external game's URL (kyp/backend/game-pipeline.md section 12): `https` on the default port, without a
 * user name or password, never on the framing page's host. The API checked the domain and the embedding
 * rules when the URL was saved; the website's CSP allows only the trusted domains.
 */
export function buildExternalUrl(
  externalUrl: string,
  hosting: Pick<FrameHosting, 'siteOrigin'>,
): URL {
  let url: URL | null = null;
  try {
    // Not `URL.parse`: Safari before 18 does not have it.
    url = new URL(externalUrl);
  } catch {
    // Left null: refused below.
  }
  if (
    url === null ||
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new FrameBuildError(
      'invalid-external-url',
      'An external game needs an https address with no port, user name or password.',
    );
  }
  refuseSiteHost(url, hosting);
  return url;
}

/**
 * The `sandbox` tokens: the base tokens, `allow-orientation-lock` when the game wants an orientation, and
 * only the extras an admin may grant. Anything else in the input is dropped, so a forbidden token such as
 * `allow-top-navigation` can never appear.
 */
export function buildSandbox(game: Pick<FrameGame, 'orientation' | 'sandboxFlags'>): string {
  const tokens: string[] = [...BASE_SANDBOX_TOKENS];
  if (game.orientation !== 'ANY') {
    tokens.push('allow-orientation-lock');
  }
  for (const flag of GAME_EXTRA_SANDBOX_FLAGS) {
    if (game.sandboxFlags.includes(flag)) {
      tokens.push(flag);
    }
  }
  return tokens.join(' ');
}

/**
 * The `allow` list: the same features the game's `Permissions-Policy` header allows (the API builds it from
 * the same data), each limited to the frame's own origin, which is the default for a feature listed
 * without an origin.
 */
export function buildAllow(
  game: Pick<FrameGame, 'isFullscreenAllowed' | 'permissions' | 'isCrossOriginIsolated'>,
): string {
  const features: string[] = [];
  if (game.isFullscreenAllowed) {
    features.push('fullscreen');
  }
  features.push(...GAME_BASE_FEATURES);
  for (const permission of GAME_PERMISSIONS) {
    if (game.permissions.includes(permission)) {
      features.push(...GAME_PERMISSION_FEATURES[permission]);
    }
  }
  if (game.isCrossOriginIsolated) {
    features.push('cross-origin-isolated');
  }
  return features.join('; ');
}

function frameSpec(src: URL, game: ExternalFrameGame | FrameGame): FrameSpec {
  return {
    src: src.href,
    title: `${game.title} game`,
    sandbox: buildSandbox(game),
    allow: buildAllow(game),
    referrerPolicy: 'strict-origin-when-cross-origin',
  };
}

export function buildFrameSpec(game: FrameGame, hosting: FrameHosting): FrameSpec {
  return frameSpec(buildGameUrl(game, hosting), game);
}

/**
 * A private preview's frame: the API's preview URL (`buildPreviewUrl`), with exactly the sandbox and
 * `allow` list of public play, so a preview never has more power than the published game will.
 */
export function buildPreviewFrameSpec(
  game: FrameGame,
  previewSource: string,
  hosting: FrameHosting,
): FrameSpec {
  return frameSpec(buildPreviewUrl(game, previewSource, hosting), game);
}

/** An external game's frame: its own URL, with exactly the sandbox and `allow` list of a hosted game. */
export function buildExternalFrameSpec(
  game: ExternalFrameGame,
  hosting: Pick<FrameHosting, 'siteOrigin'>,
): FrameSpec {
  return frameSpec(buildExternalUrl(game.externalUrl, hosting), game);
}
