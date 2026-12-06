import { describe, expect, it } from 'vitest';

import { SAMPLE_GAME } from './adapters/adapter.test-helpers.js';
import { GAME_ADAPTERS, resolveAdapter } from './registry.js';
import type { GameAdapter } from './types.js';

function fakeAdapter(name: GameAdapter['name'], canHandle: boolean): GameAdapter {
  return {
    name,
    canHandle: () => canHandle,
    checkSupport: () => ({ outcome: 'pass' }),
    buildFrame: () => {
      throw new Error('not used');
    },
    attach: () => {
      throw new Error('not used');
    },
  };
}

describe('resolveAdapter', () => {
  it.each(['HTML5', 'PHASER', 'CONSTRUCT', 'GODOT', 'PLAYCANVAS', 'THREEJS'] as const)(
    'loads an uploaded %s build with the hosted HTML5 adapter',
    (engine) => {
      for (const integrationMethod of ['ZIP_UPLOAD', 'FOLDER_UPLOAD'] as const) {
        expect(resolveAdapter({ ...SAMPLE_GAME, engine, integrationMethod })?.name).toBe(
          'hosted-html5',
        );
      }
    },
  );

  it('reports no adapter as null for a game nothing registered can load', () => {
    // Unity, external and custom games get their adapters in later steps.
    expect(resolveAdapter({ ...SAMPLE_GAME, engine: 'UNITY_WEBGL' })).toBeNull();
    expect(resolveAdapter({ ...SAMPLE_GAME, integrationMethod: 'EXTERNAL_URL' })).toBeNull();
    expect(resolveAdapter({ ...SAMPLE_GAME, integrationMethod: 'CUSTOM' })).toBeNull();
    expect(resolveAdapter(SAMPLE_GAME, [])).toBeNull();
  });

  it('uses the first adapter in the list that can handle the game', () => {
    const adapters = [
      fakeAdapter('custom', false),
      fakeAdapter('external-iframe', true),
      fakeAdapter('hosted-html5', true),
    ];
    expect(resolveAdapter(SAMPLE_GAME, adapters)?.name).toBe('external-iframe');
  });

  it('registers each adapter once', () => {
    const names = GAME_ADAPTERS.map((adapter) => adapter.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
