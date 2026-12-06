import { GAME_PERMISSIONS, type GamePermission } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  BASE_SANDBOX_TOKENS,
  buildAllow,
  buildExternalFrameSpec,
  buildExternalUrl,
  buildFrameSpec,
  buildGameUrl,
  buildPreviewFrameSpec,
  buildPreviewUrl,
  buildSandbox,
  FrameBuildError,
  type ExternalFrameGame,
  type FrameBuildErrorCode,
  type FrameGame,
  type FrameHosting,
} from './frame-builder.js';

const BUILD_ID = '0190f0f0-0000-7000-8000-0000000000b1';

const GAME: FrameGame = {
  title: 'Car Racing',
  gameKey: 'g7k2m9xq4',
  buildId: BUILD_ID,
  entryPoint: 'index.html',
  runtimeParameters: {},
  orientation: 'ANY',
  isFullscreenAllowed: true,
  permissions: [],
  sandboxFlags: [],
  isCrossOriginIsolated: false,
};

const PRODUCTION: FrameHosting = {
  gameDomain: 'play.zappyo.games',
  protocol: 'https',
  siteOrigin: 'https://zappyo.games',
};

const LOCAL: FrameHosting = {
  gameDomain: 'games.localhost:8080',
  protocol: 'http',
  siteOrigin: 'http://localhost:3000',
};

/** Tokens a game may never have, whatever its data says (game-player.md section 5). */
const FORBIDDEN_TOKENS = [
  'allow-modals',
  'allow-downloads',
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-top-navigation-to-custom-protocols',
  'allow-popups-to-escape-sandbox',
  'allow-presentation',
  'allow-storage-access-by-user-activation',
];

function codeOf(build: () => unknown): FrameBuildErrorCode | 'no error' {
  try {
    build();
  } catch (error) {
    if (error instanceof FrameBuildError) {
      return error.code;
    }
    throw error;
  }
  return 'no error';
}

describe('buildFrameSpec', () => {
  it('builds the exact frame for a sample game', () => {
    expect(buildFrameSpec(GAME, PRODUCTION)).toEqual({
      src: `https://g7k2m9xq4.play.zappyo.games/${BUILD_ID}/index.html`,
      title: 'Car Racing game',
      sandbox: 'allow-scripts allow-same-origin allow-pointer-lock',
      allow: 'fullscreen; gamepad; autoplay',
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
  });

  it('uses the local game domain with its port and protocol', () => {
    expect(buildFrameSpec(GAME, LOCAL).src).toBe(
      `http://g7k2m9xq4.games.localhost:8080/${BUILD_ID}/index.html`,
    );
  });
});

describe('buildGameUrl', () => {
  it('adds the runtime parameters as the query string, encoding each name and value', () => {
    const url = buildGameUrl(
      {
        ...GAME,
        runtimeParameters: { level: '3', 'mode.x': 'a b&c=d#e', lang: 'é', empty: '' },
      },
      PRODUCTION,
    );
    expect(url.search).toBe('?level=3&mode.x=a+b%26c%3Dd%23e&lang=%C3%A9&empty=');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      level: '3',
      'mode.x': 'a b&c=d#e',
      lang: 'é',
      empty: '',
    });
    expect(url.hash).toBe('');
    expect(url.pathname).toBe(`/${BUILD_ID}/index.html`);
  });

  it('has no query string without runtime parameters', () => {
    expect(buildGameUrl(GAME, PRODUCTION).href).toBe(
      `https://g7k2m9xq4.play.zappyo.games/${BUILD_ID}/index.html`,
    );
  });

  it('keeps an entry point in sub-folders, encoding each part', () => {
    const url = (entryPoint: string) => buildGameUrl({ ...GAME, entryPoint }, PRODUCTION).pathname;
    expect(url('game/web/index.html')).toBe(`/${BUILD_ID}/game/web/index.html`);
    expect(url('My Game/index (1).html')).toBe(`/${BUILD_ID}/My%20Game/index%20(1).html`);
    expect(url('jeu/éte.html')).toBe(`/${BUILD_ID}/jeu/%C3%A9te.html`);
    // Characters with a meaning in URLs stay part of the file name.
    expect(url('a?b#c%d.html')).toBe(`/${BUILD_ID}/a%3Fb%23c%25d.html`);
    expect(url('%2e%2e/index.html')).toBe(`/${BUILD_ID}/%252e%252e/index.html`);
  });

  it.each([
    '',
    '/index.html',
    'index.html/',
    'game//index.html',
    '../index.html',
    'game/../../index.html',
    './index.html',
    'game\\index.html',
    'index\u0000.html',
    'index\u007f.html',
    'index\n.html',
  ])('refuses the entry point %j, which could leave the build folder', (entryPoint) => {
    expect(codeOf(() => buildGameUrl({ ...GAME, entryPoint }, PRODUCTION))).toBe(
      'invalid-entry-point',
    );
  });

  it('refuses to build without a game domain', () => {
    for (const gameDomain of [undefined, '', '   ']) {
      expect(codeOf(() => buildGameUrl(GAME, { ...PRODUCTION, gameDomain }))).toBe(
        'missing-game-domain',
      );
    }
  });

  it.each(['Play.Zappyo.Games', 'play.zappyo.games/x', 'user@play.zappyo.games', 'play zappyo'])(
    'refuses the game domain %j',
    (gameDomain) => {
      expect(codeOf(() => buildGameUrl(GAME, { ...PRODUCTION, gameDomain }))).toBe(
        'invalid-game-domain',
      );
    },
  );

  it.each(['', 'abc', 'G7K2M9XQ4', 'g7k2-m9xq4', 'evil.com/x', 'x'.repeat(33)])(
    'refuses the game key %j',
    (gameKey) => {
      expect(codeOf(() => buildGameUrl({ ...GAME, gameKey }, PRODUCTION))).toBe('invalid-game-key');
    },
  );

  it.each(['', 'latest', '../0190f0f0', `${BUILD_ID}/..`, BUILD_ID.toUpperCase()])(
    'refuses the build id %j',
    (buildId) => {
      expect(codeOf(() => buildGameUrl({ ...GAME, buildId }, PRODUCTION))).toBe('invalid-build-id');
    },
  );

  it('refuses a game on the host of the page that frames it, whatever the port', () => {
    // GAME_DOMAIN set to a parent of the game key's host would put the game on the site's own host.
    const sameHost = {
      gameDomain: 'zappyo.games',
      protocol: 'https',
      siteOrigin: 'https://g7k2m9xq4.zappyo.games',
    } as const;
    expect(codeOf(() => buildGameUrl(GAME, sameHost))).toBe('same-host-as-site');
    const otherPort = { ...sameHost, gameDomain: 'zappyo.games:8443' };
    expect(codeOf(() => buildGameUrl(GAME, otherPort))).toBe('same-host-as-site');
    expect(codeOf(() => buildGameUrl(GAME, PRODUCTION))).toBe('no error');
  });

  it('gives a readable error', () => {
    expect(() => buildGameUrl(GAME, { ...PRODUCTION, gameDomain: undefined })).toThrow(
      new FrameBuildError('missing-game-domain', 'GAME_DOMAIN is not configured.'),
    );
  });
});

describe('buildSandbox', () => {
  it('gives every game the base tokens and nothing else by default', () => {
    expect(buildSandbox(GAME).split(' ')).toEqual([...BASE_SANDBOX_TOKENS]);
  });

  it('adds orientation lock when the game sets an orientation', () => {
    for (const orientation of ['LANDSCAPE', 'PORTRAIT'] as const) {
      expect(buildSandbox({ ...GAME, orientation })).toContain('allow-orientation-lock');
    }
    expect(buildSandbox(GAME)).not.toContain('allow-orientation-lock');
  });

  it('adds popups and forms only when granted', () => {
    expect(buildSandbox({ ...GAME, sandboxFlags: ['allow-forms', 'allow-popups'] })).toBe(
      'allow-scripts allow-same-origin allow-pointer-lock allow-popups allow-forms',
    );
  });

  it('never gives a forbidden token, whatever the input', () => {
    const forged: unknown[] = [...FORBIDDEN_TOKENS, 'allow-popups allow-modals', ' allow-forms'];
    const game: unknown = { ...GAME, orientation: 'LANDSCAPE', sandboxFlags: forged };
    const sandbox: unknown = Reflect.apply(buildSandbox, undefined, [game]);
    expect(sandbox).toBe(
      'allow-scripts allow-same-origin allow-pointer-lock allow-orientation-lock',
    );
  });
});

describe('buildAllow', () => {
  it('gives every game gamepad and autoplay, and fullscreen when allowed', () => {
    expect(buildAllow(GAME)).toBe('fullscreen; gamepad; autoplay');
    expect(buildAllow({ ...GAME, isFullscreenAllowed: false })).toBe('gamepad; autoplay');
  });

  it.each<[GamePermission, string]>([
    ['MOTION_SENSORS', 'accelerometer; gyroscope'],
    ['MICROPHONE', 'microphone'],
    ['CAMERA', 'camera'],
    ['CLIPBOARD_WRITE', 'clipboard-write'],
  ])('adds exactly the features of %s', (permission, features) => {
    expect(buildAllow({ ...GAME, permissions: [permission] })).toBe(
      `fullscreen; gamepad; autoplay; ${features}`,
    );
  });

  it('lists every permission once, in a fixed order', () => {
    const all = buildAllow({ ...GAME, permissions: [...GAME_PERMISSIONS].reverse() });
    expect(all).toBe(
      'fullscreen; gamepad; autoplay; accelerometer; gyroscope; microphone; camera; clipboard-write',
    );
  });

  it('adds cross-origin isolation only when the game turns it on', () => {
    expect(buildAllow({ ...GAME, isCrossOriginIsolated: true })).toBe(
      'fullscreen; gamepad; autoplay; cross-origin-isolated',
    );
  });

  it('never gives a feature no permission names, whatever the input', () => {
    const forged: unknown = { ...GAME, permissions: ['GEOLOCATION', 'camera', 'toString'] };
    expect(Reflect.apply(buildAllow, undefined, [forged])).toBe('fullscreen; gamepad; autoplay');
  });
});

describe('buildExternalUrl', () => {
  const SITE = { siteOrigin: 'https://zappyo.games' };

  it('keeps an https address as it is', () => {
    expect(
      buildExternalUrl('https://games.example.com/car-racing/play?lang=en#start', SITE).href,
    ).toBe('https://games.example.com/car-racing/play?lang=en#start');
  });

  it.each([
    'http://games.example.com/play',
    'https://games.example.com:8443/play',
    'https://player@games.example.com/play',
    'https://:secret@games.example.com/play',
    'javascript:alert(1)',
    'data:text/html,<p>game</p>',
    '//games.example.com/play',
    'games.example.com/play',
    '',
  ])('refuses %j', (address) => {
    expect(() => buildExternalUrl(address, SITE)).toThrow(
      expect.objectContaining({ code: 'invalid-external-url' }),
    );
  });

  it("refuses the framing page's own host", () => {
    expect(() => buildExternalUrl('https://zappyo.games/play', SITE)).toThrow(
      expect.objectContaining({ code: 'same-host-as-site' }),
    );
  });
});

describe('buildExternalFrameSpec', () => {
  const EXTERNAL: ExternalFrameGame = {
    title: 'Car Racing',
    externalUrl: 'https://games.example.com/car-racing/',
    orientation: 'LANDSCAPE',
    isFullscreenAllowed: true,
    permissions: ['CAMERA'],
    sandboxFlags: ['allow-popups'],
    isCrossOriginIsolated: false,
  };

  it('gives the external address the same attributes as a hosted game', () => {
    const hosted = buildFrameSpec({ ...GAME, ...EXTERNAL }, PRODUCTION);
    expect(buildExternalFrameSpec(EXTERNAL, PRODUCTION)).toEqual({
      ...hosted,
      src: 'https://games.example.com/car-racing/',
    });
    expect(hosted.sandbox).toBe(
      'allow-scripts allow-same-origin allow-pointer-lock allow-orientation-lock allow-popups',
    );
  });

  it('never gives an external game a forbidden sandbox token, whatever the input', () => {
    const forged: unknown = { ...EXTERNAL, sandboxFlags: [...FORBIDDEN_TOKENS, 'allow-forms'] };
    const spec: unknown = Reflect.apply(buildExternalFrameSpec, undefined, [forged, PRODUCTION]);
    expect(spec).toEqual(
      expect.objectContaining({
        sandbox:
          'allow-scripts allow-same-origin allow-pointer-lock allow-orientation-lock allow-forms',
      }),
    );
  });
});

describe('buildPreviewUrl', () => {
  const TOKEN = 'v1.0190f0f0abcdefgh.Zx_9-~';
  const PREVIEW = `https://preview-g7k2m9xq4.play.zappyo.games/${TOKEN}/${BUILD_ID}/index.html`;
  const ADMIN: FrameHosting = { ...PRODUCTION, siteOrigin: 'https://admin.zappyo.games' };

  it("takes the API's preview URL as it is", () => {
    expect(buildPreviewUrl(GAME, PREVIEW, ADMIN).href).toBe(PREVIEW);
  });

  it('adds the runtime parameters, as for public play', () => {
    const game = { ...GAME, runtimeParameters: { level: '2', name: 'a b&c' } };
    expect(buildPreviewUrl(game, PREVIEW, ADMIN).href).toBe(`${PREVIEW}?level=2&name=a+b%26c`);
  });

  it('accepts a nested, encoded entry point and the local game domain with its port', () => {
    const game = { ...GAME, entryPoint: 'My Game/index.html' };
    const local = `http://preview-g7k2m9xq4.games.localhost:8080/${TOKEN}/${BUILD_ID}/My%20Game/index.html`;
    const admin: FrameHosting = { ...LOCAL, siteOrigin: 'http://localhost:3001' };
    expect(buildPreviewUrl(game, local, admin).href).toBe(local);
  });

  it.each([
    ['the public game host', `https://g7k2m9xq4.play.zappyo.games/${TOKEN}/${BUILD_ID}/index.html`],
    ['another game', `https://preview-a1b2c3d4e.play.zappyo.games/${TOKEN}/${BUILD_ID}/index.html`],
    ['another site', `https://preview-g7k2m9xq4.example.com/${TOKEN}/${BUILD_ID}/index.html`],
    [
      'a look-alike host',
      `https://preview-g7k2m9xq4.play.zappyo.games.example.com/${TOKEN}/${BUILD_ID}/index.html`,
    ],
    ['http', `http://preview-g7k2m9xq4.play.zappyo.games/${TOKEN}/${BUILD_ID}/index.html`],
    [
      'another port',
      `https://preview-g7k2m9xq4.play.zappyo.games:8443/${TOKEN}/${BUILD_ID}/index.html`,
    ],
    [
      'a user name',
      `https://admin@preview-g7k2m9xq4.play.zappyo.games/${TOKEN}/${BUILD_ID}/index.html`,
    ],
    ['no token', `https://preview-g7k2m9xq4.play.zappyo.games/${BUILD_ID}/index.html`],
    ['a short token', `https://preview-g7k2m9xq4.play.zappyo.games/abc/${BUILD_ID}/index.html`],
    [
      'a token with other characters',
      `https://preview-g7k2m9xq4.play.zappyo.games/${TOKEN}%2F%2E/${BUILD_ID}/index.html`,
    ],
    [
      'another build',
      `https://preview-g7k2m9xq4.play.zappyo.games/${TOKEN}/0190f0f0-0000-7000-8000-0000000000b2/index.html`,
    ],
    [
      'another entry point',
      `https://preview-g7k2m9xq4.play.zappyo.games/${TOKEN}/${BUILD_ID}/other.html`,
    ],
    ['a query', `https://preview-g7k2m9xq4.play.zappyo.games/${TOKEN}/${BUILD_ID}/index.html?x=1`],
    ['a fragment', `https://preview-g7k2m9xq4.play.zappyo.games/${TOKEN}/${BUILD_ID}/index.html#x`],
    ['a relative address', `/${TOKEN}/${BUILD_ID}/index.html`],
    ['a script address', 'javascript:alert(1)'],
    ['not an address', 'not a url'],
  ])('refuses %s', (_name, source) => {
    expect(codeOf(() => buildPreviewUrl(GAME, source, ADMIN))).toBe('invalid-preview-source');
  });

  it('checks the game domain, key and build id first, like public play', () => {
    expect(codeOf(() => buildPreviewUrl(GAME, PREVIEW, { ...ADMIN, gameDomain: undefined }))).toBe(
      'missing-game-domain',
    );
    expect(codeOf(() => buildPreviewUrl({ ...GAME, gameKey: 'G!' }, PREVIEW, ADMIN))).toBe(
      'invalid-game-key',
    );
    expect(codeOf(() => buildPreviewUrl({ ...GAME, buildId: 'x' }, PREVIEW, ADMIN))).toBe(
      'invalid-build-id',
    );
  });
});

describe('buildPreviewFrameSpec', () => {
  it('has exactly the sandbox and allow list of public play; only the address differs', () => {
    const game: FrameGame = {
      ...GAME,
      orientation: 'LANDSCAPE',
      sandboxFlags: ['allow-popups'],
      permissions: ['MICROPHONE'],
    };
    const source = `https://preview-g7k2m9xq4.play.zappyo.games/abcdefghijklmnop/${BUILD_ID}/index.html`;
    const admin: FrameHosting = { ...PRODUCTION, siteOrigin: 'https://admin.zappyo.games' };
    expect(buildPreviewFrameSpec(game, source, admin)).toEqual({
      ...buildFrameSpec(game, admin),
      src: source,
    });
  });
});
