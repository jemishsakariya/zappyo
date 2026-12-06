import { describe, expect, it } from 'vitest';

import { SAMPLE_EXTERNAL_GAME, SAMPLE_GAME } from './adapters/adapter.test-helpers.js';
import { GAME_ADAPTERS, resolveAdapter } from './registry.js';
import type { GameAdapter } from './types.js';

function fakeAdapter(name: GameAdapter['name'], canHandle: boolean): GameAdapter {
  return {
    name,
    canHandle: () => canHandle,
    checkSupport: () => ({ outcome: 'pass' }),
    warnings: () => [],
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

  it('loads an uploaded Unity build with the Unity adapter', () => {
    for (const integrationMethod of ['ZIP_UPLOAD', 'FOLDER_UPLOAD'] as const) {
      expect(
        resolveAdapter({ ...SAMPLE_GAME, engine: 'UNITY_WEBGL', integrationMethod })?.name,
      ).toBe('unity-webgl');
    }
  });

  it('loads an external game with the external iframe adapter, whatever its engine', () => {
    expect(resolveAdapter(SAMPLE_EXTERNAL_GAME)?.name).toBe('external-iframe');
    expect(resolveAdapter({ ...SAMPLE_EXTERNAL_GAME, engine: 'HTML5' })?.name).toBe(
      'external-iframe',
    );
  });

  it('loads a custom game with the custom adapter, by method or by game type', () => {
    expect(resolveAdapter({ ...SAMPLE_GAME, integrationMethod: 'CUSTOM' })?.name).toBe('custom');
    expect(resolveAdapter({ ...SAMPLE_GAME, engine: 'CUSTOM' })?.name).toBe('custom');
    expect(
      resolveAdapter({ ...SAMPLE_GAME, integrationMethod: 'CUSTOM', engine: 'UNITY_WEBGL' })?.name,
    ).toBe('custom');
  });

  it('reports no adapter as null for a game nothing registered can load', () => {
    expect(resolveAdapter(SAMPLE_GAME, [])).toBeNull();
    // An uploaded build marked with the external engine: only the external adapter claims it.
    expect(resolveAdapter({ ...SAMPLE_GAME, engine: 'EXTERNAL_IFRAME' })?.name).toBe(
      'external-iframe',
    );
  });

  it('uses the first adapter in the list that can handle the game', () => {
    const adapters = [
      fakeAdapter('custom', false),
      fakeAdapter('external-iframe', true),
      fakeAdapter('hosted-html5', true),
    ];
    expect(resolveAdapter(SAMPLE_GAME, adapters)?.name).toBe('external-iframe');
  });

  it('asks the special adapters before the general one', () => {
    expect(GAME_ADAPTERS.map((adapter) => adapter.name)).toEqual([
      'custom',
      'external-iframe',
      'unity-webgl',
      'hosted-html5',
    ]);
  });

  it('registers each adapter once', () => {
    const names = GAME_ADAPTERS.map((adapter) => adapter.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
