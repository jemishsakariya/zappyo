/**
 * The files the production-stack check puts in storage before the outside checks, written from inside the
 * worker container with the worker's own storage key (Garage is on the internal network only, so nothing
 * outside the stack can write them):
 *
 * - the game header samples (`@zappyo/test-fixtures`), for game-headers.integration.test.ts;
 * - an `index.html` under a build id no game has, which the game-origin check must refuse, the way it
 *   refuses a build that is not live;
 * - a file in quarantine, which no host may serve.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { gameHeaderSamples } from '@zappyo/test-fixtures';

import { CHECK_GAME_KEY_PREFIX } from './plan.js';

export interface SeedObject {
  bucket: 'games' | 'quarantine';
  key: string;
  base64: string;
  contentType: string;
  contentEncoding?: string;
  cacheControl?: string;
}

export interface CheckFiles {
  headerSamples: { gameKey: string; buildId: string };
  draftPage: { gameKey: string; buildId: string };
  quarantineKey: string;
  objects: SeedObject[];
}

/** A game key the check makes up: lower-case letters and digits, starting with the stack's key letter. */
function checkGameKey(): string {
  return `${CHECK_GAME_KEY_PREFIX}c${randomBytes(5).toString('hex')}`;
}

export function checkFiles(): CheckFiles {
  const headerSamples = { gameKey: checkGameKey(), buildId: randomUUID() };
  const draftPage = { gameKey: checkGameKey(), buildId: randomUUID() };
  const quarantineKey = `uploads/${randomUUID()}/archive.zip`;
  const objects: SeedObject[] = [
    ...gameHeaderSamples().map((sample) => ({
      bucket: 'games' as const,
      key: `games/${headerSamples.gameKey}/builds/${headerSamples.buildId}/${sample.path}`,
      base64: Buffer.from(sample.data).toString('base64'),
      contentType: sample.contentType,
      ...(sample.contentEncoding === undefined ? {} : { contentEncoding: sample.contentEncoding }),
      cacheControl: sample.cacheControl,
    })),
    {
      bucket: 'games',
      key: `games/${draftPage.gameKey}/builds/${draftPage.buildId}/index.html`,
      base64: Buffer.from('<!doctype html><title>Not live</title>').toString('base64'),
      contentType: 'text/html; charset=utf-8',
      cacheControl: 'public, max-age=60',
    },
    {
      bucket: 'quarantine',
      key: quarantineKey,
      base64: Buffer.from('PK quarantined by the production-stack check').toString('base64'),
      contentType: 'application/zip',
    },
  ];
  return { headerSamples, draftPage, quarantineKey, objects };
}

/**
 * Run inside the worker container (`node --input-type=module -e`): reads the objects as JSON on stdin and
 * writes them with the worker's storage settings.
 */
export const WRITE_OBJECTS_SCRIPT = `
import { createStorage, parseStorageConfig } from '@zappyo/storage';
let input = '';
for await (const chunk of process.stdin) input += chunk;
const storage = createStorage(parseStorageConfig(process.env));
for (const item of JSON.parse(input)) {
  const headers = { contentType: item.contentType };
  if (item.contentEncoding !== undefined) headers.contentEncoding = item.contentEncoding;
  if (item.cacheControl !== undefined) headers.cacheControl = item.cacheControl;
  await storage.putObject(item.bucket, item.key, Buffer.from(item.base64, 'base64'), headers);
}
storage.close();
process.stdout.write('stored ' + String(JSON.parse(input).length) + ' files\\n');
`;
