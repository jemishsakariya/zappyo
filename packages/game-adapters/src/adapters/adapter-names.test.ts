import { GAME_TYPES, INTEGRATION_METHODS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { ADAPTER_BY_ENGINE, adapterNameFor } from './adapter-names.js';

describe('adapterNameFor', () => {
  it.each([
    ['HTML5', 'hosted-html5'],
    ['PHASER', 'hosted-html5'],
    ['CONSTRUCT', 'hosted-html5'],
    ['GODOT', 'hosted-html5'],
    ['PLAYCANVAS', 'hosted-html5'],
    ['THREEJS', 'hosted-html5'],
    ['UNITY_WEBGL', 'unity-webgl'],
    ['EXTERNAL_IFRAME', 'external-iframe'],
    ['CUSTOM', 'custom'],
  ] as const)('gives an uploaded %s build the %s adapter', (engine, name) => {
    expect(adapterNameFor({ integrationMethod: 'ZIP_UPLOAD', engine })).toBe(name);
    expect(adapterNameFor({ integrationMethod: 'FOLDER_UPLOAD', engine })).toBe(name);
  });

  it('lets the external and custom methods decide whatever the engine', () => {
    for (const engine of GAME_TYPES) {
      expect(adapterNameFor({ integrationMethod: 'EXTERNAL_URL', engine })).toBe('external-iframe');
      expect(adapterNameFor({ integrationMethod: 'CUSTOM', engine })).toBe('custom');
    }
  });

  it('has an adapter for every engine and method', () => {
    expect(Object.keys(ADAPTER_BY_ENGINE).sort()).toEqual([...GAME_TYPES].sort());
    for (const integrationMethod of INTEGRATION_METHODS) {
      for (const engine of GAME_TYPES) {
        expect(adapterNameFor({ integrationMethod, engine })).toEqual(expect.any(String));
      }
    }
  });
});
