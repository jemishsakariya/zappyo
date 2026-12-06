import { DEFAULT_RUNTIME_CONFIG } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  buildContentSecurityPolicy,
  buildGameDocumentHeaders,
  buildPermissionsPolicy,
  type DocumentHeaderConfig,
} from './game-document-headers.js';

const DEFAULTS: DocumentHeaderConfig = {
  isFullscreenAllowed: DEFAULT_RUNTIME_CONFIG.isFullscreenAllowed,
  iframePermissions: [],
  isCrossOriginIsolated: false,
  networkAllowlist: [],
  extraHeaders: { imageSources: [], mediaSources: [], fontSources: [] },
};
const WEBSITE = { frameAncestor: 'https://zappyo.com' };

/** The policy as a map of directive name to its sources. */
function directivesOf(policy: string): Map<string, string[]> {
  return new Map(
    policy.split('; ').map((part) => {
      const [name = '', ...sources] = part.split(' ');
      return [name, sources];
    }),
  );
}

/** The policy as a map of feature to its allowlist. */
function featuresOf(policy: string): Map<string, string> {
  return new Map(
    policy.split(', ').map((part) => {
      const [feature = '', allowlist = ''] = part.split('=');
      return [feature, allowlist];
    }),
  );
}

describe('the Content-Security-Policy of a game document', () => {
  it('is exactly this with the default configuration', () => {
    expect(buildContentSecurityPolicy(DEFAULTS, WEBSITE)).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "media-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self' data: blob:",
        "worker-src 'self' blob:",
        "frame-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        'frame-ancestors https://zappyo.com',
      ].join('; '),
    );
  });

  it('lets the game contact only the hosts in its network allowlist, over https and wss', () => {
    const directives = directivesOf(
      buildContentSecurityPolicy(
        { ...DEFAULTS, networkAllowlist: ['api.example.com', 'scores.example.org'] },
        WEBSITE,
      ),
    );
    expect(directives.get('connect-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://api.example.com',
      'wss://api.example.com',
      'https://scores.example.org',
      'wss://scores.example.org',
    ]);
    // The allowlist widens nothing else.
    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('img-src')).toEqual(["'self'", 'data:', 'blob:']);
  });

  it('adds the extra image, media and font sources each to its own directive, over https only', () => {
    const directives = directivesOf(
      buildContentSecurityPolicy(
        {
          ...DEFAULTS,
          extraHeaders: {
            imageSources: ['img.example.com'],
            mediaSources: ['cdn.example.com'],
            fontSources: ['fonts.example.com'],
          },
        },
        WEBSITE,
      ),
    );
    expect(directives.get('img-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://img.example.com',
    ]);
    expect(directives.get('media-src')).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://cdn.example.com',
    ]);
    expect(directives.get('font-src')).toEqual(["'self'", 'data:', 'https://fonts.example.com']);
    expect(directives.get('connect-src')).toEqual(["'self'", 'data:', 'blob:']);
  });

  it('lets only the given origin frame the game', () => {
    const preview = directivesOf(
      buildContentSecurityPolicy(DEFAULTS, { frameAncestor: 'https://admin.zappyo.com' }),
    );
    expect(preview.get('frame-ancestors')).toEqual(['https://admin.zappyo.com']);
  });

  it('never allows plugins or a wildcard source', () => {
    const policy = buildContentSecurityPolicy(
      { ...DEFAULTS, networkAllowlist: ['api.example.com'] },
      WEBSITE,
    );
    expect(directivesOf(policy).get('object-src')).toEqual(["'none'"]);
    expect(policy).not.toMatch(/(^|\s)(\*|https:|wss:|http:)(;|\s|$)/);
  });
});

describe('the Permissions-Policy of a game document', () => {
  it('allows fullscreen, gamepads and autoplay by default and nothing else', () => {
    const features = featuresOf(buildPermissionsPolicy(DEFAULTS));
    const allowed = [...features].filter(([, allowlist]) => allowlist === '(self)');
    expect(allowed.map(([feature]) => feature)).toEqual(['fullscreen', 'gamepad', 'autoplay']);
    for (const feature of ['accelerometer', 'microphone', 'camera', 'geolocation', 'payment']) {
      expect(features.get(feature)).toBe('()');
    }
  });

  it('turns fullscreen off when the game may not use it', () => {
    expect(
      featuresOf(buildPermissionsPolicy({ ...DEFAULTS, isFullscreenAllowed: false })).get(
        'fullscreen',
      ),
    ).toBe('()');
  });

  it('turns on the features of each permission the admin gave', () => {
    const features = featuresOf(
      buildPermissionsPolicy({
        ...DEFAULTS,
        iframePermissions: ['MOTION_SENSORS', 'CLIPBOARD_WRITE'],
      }),
    );
    expect(features.get('accelerometer')).toBe('(self)');
    expect(features.get('gyroscope')).toBe('(self)');
    expect(features.get('clipboard-write')).toBe('(self)');
    expect(features.get('microphone')).toBe('()');
    expect(features.get('camera')).toBe('()');
  });

  it('gives microphone and camera each on their own', () => {
    const microphone = featuresOf(
      buildPermissionsPolicy({ ...DEFAULTS, iframePermissions: ['MICROPHONE'] }),
    );
    expect(microphone.get('microphone')).toBe('(self)');
    expect(microphone.get('camera')).toBe('()');
    const camera = featuresOf(
      buildPermissionsPolicy({ ...DEFAULTS, iframePermissions: ['CAMERA'] }),
    );
    expect(camera.get('camera')).toBe('(self)');
    expect(camera.get('microphone')).toBe('()');
  });

  it('keeps location, payment and device access off whatever is allowed', () => {
    const features = featuresOf(
      buildPermissionsPolicy({
        ...DEFAULTS,
        iframePermissions: ['MOTION_SENSORS', 'MICROPHONE', 'CAMERA', 'CLIPBOARD_WRITE'],
      }),
    );
    for (const feature of [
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
    ]) {
      expect(features.get(feature)).toBe('()');
    }
    expect(new Set(features.keys()).size).toBe(features.size);
  });
});

describe('buildGameDocumentHeaders', () => {
  it('asks for cross-origin isolation only when the option is on', () => {
    expect(buildGameDocumentHeaders(DEFAULTS, WEBSITE).isCrossOriginIsolated).toBe(false);
    expect(
      buildGameDocumentHeaders({ ...DEFAULTS, isCrossOriginIsolated: true }, WEBSITE)
        .isCrossOriginIsolated,
    ).toBe(true);
  });

  it('returns both policies', () => {
    const headers = buildGameDocumentHeaders(DEFAULTS, WEBSITE);
    expect(headers.contentSecurityPolicy).toBe(buildContentSecurityPolicy(DEFAULTS, WEBSITE));
    expect(headers.permissionsPolicy).toBe(buildPermissionsPolicy(DEFAULTS));
  });
});
