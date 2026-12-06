import { describe, expect, it } from 'vitest';

import { checkContract } from '../../test/contract-checks.js';
import { DEFAULT_RUNTIME_CONFIG, PutRuntimeConfigBodySchema } from './runtime-config.schemas.js';

const VALID = {
  ...DEFAULT_RUNTIME_CONFIG,
  aspectRatio: '9:16',
  orientation: 'PORTRAIT',
  iframePermissions: ['MOTION_SENSORS', 'CLIPBOARD_WRITE'],
  sandboxFlags: ['allow-popups'],
  networkAllowlist: ['api.example.com'],
  extraHeaders: { imageSources: ['cdn.example.com'], mediaSources: [], fontSources: [] },
  runtimeParameters: { level: '3' },
  sdkCapabilities: ['PROGRESS'],
  updatedAt: null,
};

function withValue(field: string, value: unknown): boolean {
  return PutRuntimeConfigBodySchema.safeParse({ ...VALID, [field]: value }).success;
}

describe('runtime config contract', () => {
  it('accepts a full configuration and refuses unknown keys and bad enums', () => {
    checkContract({
      name: 'runtime config',
      schema: PutRuntimeConfigBodySchema,
      valid: VALID,
      enumField: 'orientation',
    });
  });

  it('accepts the defaults as they are', () => {
    expect(
      PutRuntimeConfigBodySchema.safeParse({ ...DEFAULT_RUNTIME_CONFIG, updatedAt: null }).success,
    ).toBe(true);
  });

  it('refuses sandbox flags outside the allowlist', () => {
    for (const flag of [
      'allow-top-navigation',
      'allow-top-navigation-by-user-activation',
      'allow-popups-to-escape-sandbox',
      'allow-modals',
      'allow-downloads',
      'allow-scripts',
    ]) {
      expect(withValue('sandboxFlags', [flag]), flag).toBe(false);
    }
  });

  it('refuses browser permissions outside the allowlist, and repeats', () => {
    for (const permission of ['GEOLOCATION', 'USB', 'PAYMENT', 'microphone']) {
      expect(withValue('iframePermissions', [permission]), permission).toBe(false);
    }
    expect(withValue('iframePermissions', ['CAMERA', 'CAMERA'])).toBe(false);
    expect(withValue('sdkCapabilities', ['ANALYTICS'])).toBe(false);
  });

  it('keeps the loading timeout from 5 to 600 seconds, as the database does', () => {
    expect(withValue('loadingTimeoutSeconds', 5)).toBe(true);
    expect(withValue('loadingTimeoutSeconds', 600)).toBe(true);
    expect(withValue('loadingTimeoutSeconds', 4)).toBe(false);
    expect(withValue('loadingTimeoutSeconds', 601)).toBe(false);
  });

  it('takes host names only in allowlists: no scheme, path, port or wildcard', () => {
    for (const host of [
      'https://api.example.com',
      'api.example.com/x',
      'api.example.com:8443',
      '*.example.com',
      'localhost',
    ]) {
      expect(withValue('networkAllowlist', [host]), host).toBe(false);
    }
    expect(withValue('networkAllowlist', ['API.Example.com'])).toBe(true);
  });

  it('refuses free-text extra headers and odd runtime parameters', () => {
    expect(withValue('extraHeaders', { 'Set-Cookie': 'a=b' })).toBe(false);
    expect(withValue('runtimeParameters', { 'bad key': '1' })).toBe(false);
    expect(withValue('aspectRatio', '16/9')).toBe(false);
  });
});
