/**
 * Guard for the owner's storage rule 2 (kyp/backend/storage.md): the database stores only object keys,
 * never a URL to one of our files. Any column whose name looks like a URL fails this test unless it is
 * listed below as an external link that is not one of our files (a developer's website, an external game).
 * The test reads the database schema, so `packages/storage/turbo.json` makes that file an input of `test`.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/** `Model.field` of columns that hold links to other sites. Each needs a reason. */
const EXTERNAL_URL_COLUMNS = new Map<string, string>([
  [
    'Game.externalUrl',
    "An external game's address on another site (Method C, game-pipeline.md section 12).",
  ],
  [
    'GameSubmission.externalUrl',
    'The external game or demo address a developer submits (decision 0028), never one of our files.',
  ],
  [
    'GameReport.pageUrl',
    'The website page a player reported a game from (decision 0028 section 2), never one of our files.',
  ],
  [
    'AdCampaign.targetUrl',
    'Where a sponsor or promotion banner leads: an https address or a path on this site (decision 0027).',
  ],
]);

const URL_LIKE = /(url|uri|href|link)s?$/i;

/** Every `Model.field` whose field or column name looks like a URL. */
export function findUrlColumns(schema: string): string[] {
  const found: string[] = [];
  let model: string | null = null;
  for (const rawLine of schema.split('\n')) {
    const line = rawLine.trim();
    const opened = /^model\s+(\w+)\s*\{/.exec(line);
    if (opened !== null) {
      model = opened[1] ?? null;
      continue;
    }
    if (line === '}') {
      model = null;
      continue;
    }
    if (model === null || line === '' || line.startsWith('//') || line.startsWith('@@')) {
      continue;
    }
    const field = /^(\w+)\s+\S+/.exec(line)?.[1];
    const column = /@map\("([^"]+)"\)/.exec(line)?.[1];
    if (field === undefined) {
      continue;
    }
    if (URL_LIKE.test(field) || (column !== undefined && URL_LIKE.test(column))) {
      found.push(`${model}.${field}`);
    }
  }
  return found;
}

describe('file columns in the database schema', () => {
  it('finds URL-looking columns (the guard itself works)', () => {
    const sample = [
      'model MediaAsset {',
      '  id          String @id',
      '  thumbnailUrl String @map("thumbnail_url")',
      '  storageKey  String @map("storage_key")',
      '  previewHref String',
      '  other       String @map("image_uri")',
      '  @@map("media_assets")',
      '}',
    ].join('\n');
    expect(findUrlColumns(sample)).toEqual([
      'MediaAsset.thumbnailUrl',
      'MediaAsset.previewHref',
      'MediaAsset.other',
    ]);
  });

  it('has no URL column except the listed external links', () => {
    const schemaFile = path.resolve(import.meta.dirname, '../../database/prisma/schema.prisma');
    const offenders = findUrlColumns(readFileSync(schemaFile, 'utf8')).filter(
      (column) => !EXTERNAL_URL_COLUMNS.has(column),
    );
    expect(offenders).toEqual([]);
  });
});
