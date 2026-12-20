import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { blockForHost, fillTemplate, serverBlocks } from './production-hosts.js';

const TEMPLATE = readFileSync(
  path.resolve(
    import.meta.dirname,
    '../../../infrastructure/proxy/production/zappyo.conf.template',
  ),
  'utf8',
);

/** The values of infrastructure/production/production.env.example and its "staging:" notes. */
const PRODUCTION = {
  ZAPPYO_DOMAIN: 'zappyo.games',
  ZAPPYO_SITE_HOST: 'zappyo.games',
  ZAPPYO_HOST_PREFIX: '',
  GAME_KEY_PREFIX: 'g',
  PROXY_GAME_DOMAIN: 'zappyo.games',
  STORAGE_BUCKET_QUARANTINE: 'zappyo-quarantine',
};
const STAGING = {
  ...PRODUCTION,
  ZAPPYO_SITE_HOST: 'staging.zappyo.games',
  ZAPPYO_HOST_PREFIX: 'staging-',
  GAME_KEY_PREFIX: 's',
};

const PRODUCTION_BLOCKS = serverBlocks(fillTemplate(TEMPLATE, PRODUCTION));
const STAGING_BLOCKS = serverBlocks(fillTemplate(TEMPLATE, STAGING));
const GAME = '~^(?<host_game_key>g[a-z0-9]{3,31})\\.(?<host_game_domain>zappyo.games)$';
const PREVIEW = '~^preview-(?<host_game_key>g[a-z0-9]{3,31})\\.(?<host_game_domain>zappyo.games)$';

describe('fillTemplate', () => {
  it('fills every variable and refuses one without a value', () => {
    expect(fillTemplate('a ${X}.b', { X: '' })).toBe('a .b');
    expect(() => fillTemplate('${MISSING}', {})).toThrow('${MISSING}');
  });
});

describe('production hosts (decision 0039)', () => {
  it.each([
    ['zappyo.games', 'zappyo.games'],
    ['www.zappyo.games', 'www.zappyo.games'],
    ['admin.zappyo.games', 'admin.zappyo.games'],
    ['assets.zappyo.games', 'assets.zappyo.games'],
    ['uploads.zappyo.games', 'uploads.zappyo.games'],
    ['g7k2m9xq4p.zappyo.games', GAME],
    ['preview-g7k2m9xq4p.zappyo.games', PREVIEW],
  ])('sends %s to its own server block', (host, block) => {
    expect(blockForHost(PRODUCTION_BLOCKS, host)).toBe(block);
  });

  it.each([
    // A staging game, which Cloudflare sends to staging's port; on production it is refused.
    's7k2m9xq4p.zappyo.games',
    'preview-s7k2m9xq4p.zappyo.games',
    // Two labels deep: the free certificate does not cover it, and no server block answers it.
    'g7k2m9xq4p.play.zappyo.games',
    'admin.g7k2m9xq4p.zappyo.games',
    // Staging's named hosts, and names that are not hosts at all.
    'staging.zappyo.games',
    'staging-admin.zappyo.games',
    'zappyo.games.example.org',
    'g7k2m9xq4p.zappyo.gamesx',
    'g.zappyo.games',
  ])('refuses %s', (host) => {
    expect(blockForHost(PRODUCTION_BLOCKS, host)).toBeUndefined();
  });

  it('answers a named host from its exact server name even where the game pattern fits it', () => {
    // On staging the site host starts with the key letter s and fits the game pattern too.
    expect(blockForHost(STAGING_BLOCKS, 'staging.zappyo.games')).toBe('staging.zappyo.games');
  });
});

describe('staging hosts (decision 0039)', () => {
  it.each([
    ['staging.zappyo.games', 'staging.zappyo.games'],
    ['staging-www.zappyo.games', 'staging-www.zappyo.games'],
    ['staging-admin.zappyo.games', 'staging-admin.zappyo.games'],
    ['staging-assets.zappyo.games', 'staging-assets.zappyo.games'],
    ['staging-uploads.zappyo.games', 'staging-uploads.zappyo.games'],
    ['s7k2m9xq4p.zappyo.games', GAME.replace('g[a-z0-9]', 's[a-z0-9]')],
    ['preview-s7k2m9xq4p.zappyo.games', PREVIEW.replace('g[a-z0-9]', 's[a-z0-9]')],
  ])('sends %s to its own server block', (host, block) => {
    expect(blockForHost(STAGING_BLOCKS, host)).toBe(block);
  });

  it.each([
    'zappyo.games',
    'admin.zappyo.games',
    'g7k2m9xq4p.zappyo.games',
    'preview-g7k2m9xq4p.zappyo.games',
    's7k2m9xq4p.play.zappyo.games',
  ])('refuses the production host %s', (host) => {
    expect(blockForHost(STAGING_BLOCKS, host)).toBeUndefined();
  });

  it('keeps every staging host name starting with s, so one Cloudflare rule can route them all', () => {
    const named = STAGING_BLOCKS.flatMap((block) => block.names).filter(
      (name) => name !== '_' && !name.startsWith('~'),
    );

    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((name) => !name.startsWith('s'))).toEqual([]);
  });

  it('keeps every production host name off the letter s, which Cloudflare sends to staging', () => {
    const named = PRODUCTION_BLOCKS.flatMap((block) => block.names).filter(
      (name) => name !== '_' && !name.startsWith('~'),
    );

    expect(named.filter((name) => name.startsWith('s'))).toEqual([]);
  });
});
