/**
 * The per-game headers the proxy adds to a game's documents (kyp/backend/game-pipeline.md section 10,
 * kyp/frontend/game-player.md section 6). One pure function builds them from the game's runtime
 * configuration, so the published host and the preview host send the same policy, differing only in who
 * may frame the game.
 *
 * The policy runs on the game's own origin, never ours (decision 0016): it does not protect our pages, it
 * limits what an uploaded game can reach. Games need `eval`, inline scripts and WebAssembly, so those are
 * allowed; the network is not. A game may contact only its own origin and the hosts an admin listed.
 */
import type { GamePermission, RuntimeConfig } from '@zappyo/validation';

/** The fields of the runtime configuration the headers depend on. */
export type DocumentHeaderConfig = Pick<
  RuntimeConfig,
  | 'isFullscreenAllowed'
  | 'iframePermissions'
  | 'isCrossOriginIsolated'
  | 'networkAllowlist'
  | 'extraHeaders'
>;

export interface GameDocumentHeaders {
  contentSecurityPolicy: string;
  permissionsPolicy: string;
  /** Whether to send `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`. */
  isCrossOriginIsolated: boolean;
}

export interface GameDocumentHeaderOptions {
  /** The one origin that may frame the game: the website, or the admin panel for a preview. */
  frameAncestor: string;
}

/** Browser features each game permission turns on (game-player.md section 6). */
const PERMISSION_FEATURES: Readonly<Record<GamePermission, readonly string[]>> = {
  MOTION_SENSORS: ['accelerometer', 'gyroscope'],
  MICROPHONE: ['microphone'],
  CAMERA: ['camera'],
  CLIPBOARD_WRITE: ['clipboard-write'],
};

/** Features no game may use, whatever its configuration. */
const ALWAYS_OFF_FEATURES = [
  'geolocation',
  'payment',
  'usb',
  'serial',
  'hid',
  'bluetooth',
  'midi',
  'display-capture',
  'idle-detection',
  'publickey-credentials-get',
] as const;

const httpsSources = (hosts: readonly string[]): string[] => hosts.map((host) => `https://${host}`);

function directive(name: string, sources: readonly string[]): string {
  return [name, ...sources].join(' ');
}

export function buildContentSecurityPolicy(
  config: DocumentHeaderConfig,
  { frameAncestor }: GameDocumentHeaderOptions,
): string {
  const { imageSources, mediaSources, fontSources } = config.extraHeaders;
  const networkSources = config.networkAllowlist.flatMap((host) => [
    `https://${host}`,
    `wss://${host}`,
  ]);
  return [
    directive('default-src', ["'self'"]),
    directive('script-src', [
      "'self'",
      "'unsafe-inline'",
      "'unsafe-eval'",
      "'wasm-unsafe-eval'",
      'blob:',
    ]),
    directive('style-src', ["'self'", "'unsafe-inline'"]),
    directive('img-src', ["'self'", 'data:', 'blob:', ...httpsSources(imageSources)]),
    directive('media-src', ["'self'", 'data:', 'blob:', ...httpsSources(mediaSources)]),
    directive('font-src', ["'self'", 'data:', ...httpsSources(fontSources)]),
    directive('connect-src', ["'self'", 'data:', 'blob:', ...networkSources]),
    directive('worker-src', ["'self'", 'blob:']),
    directive('frame-src', ["'self'", 'blob:']),
    directive('object-src', ["'none'"]),
    directive('base-uri', ["'self'"]),
    directive('form-action', ["'self'"]),
    directive('frame-ancestors', [frameAncestor]),
  ].join('; ');
}

export function buildPermissionsPolicy(config: DocumentHeaderConfig): string {
  const allowed = new Set(['gamepad', 'autoplay']);
  if (config.isFullscreenAllowed) {
    allowed.add('fullscreen');
  }
  for (const permission of config.iframePermissions) {
    for (const feature of PERMISSION_FEATURES[permission]) {
      allowed.add(feature);
    }
  }
  const switchable = [
    'fullscreen',
    'gamepad',
    'autoplay',
    ...Object.values(PERMISSION_FEATURES).flat(),
  ];
  return [
    ...switchable.map((feature) => `${feature}=${allowed.has(feature) ? '(self)' : '()'}`),
    ...ALWAYS_OFF_FEATURES.map((feature) => `${feature}=()`),
  ].join(', ');
}

export function buildGameDocumentHeaders(
  config: DocumentHeaderConfig,
  options: GameDocumentHeaderOptions,
): GameDocumentHeaders {
  return {
    contentSecurityPolicy: buildContentSecurityPolicy(config, options),
    permissionsPolicy: buildPermissionsPolicy(config),
    isCrossOriginIsolated: config.isCrossOriginIsolated,
  };
}
