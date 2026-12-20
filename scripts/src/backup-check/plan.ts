/**
 * The settings and the SQL of the backup check (`pnpm backup:check`, P8-PL-07, decision 0033). The check backs up
 * a production stack (docker-compose.prod.yml with the production-stack check's settings, plan.ts of
 * prod-check) to a stand-in for the off-server store, removes that stack with its volumes, and restores the
 * backup into a new Compose project, the way kyp/runbooks.md ("Restore a backup") restores a lost server.
 *
 * - The off-server store is a Garage container on a network of its own, made before the first stack and
 *   removed after the last one; only the backup container joins that network
 *   (infrastructure/backup/check/compose.backup-check.yml).
 * - The age key pair is made for the run; the private key is written to the check's folder only and is
 *   given to the restore command alone, as the owner would bring theirs to a new server.
 * - Both stacks use the same environment file: the owner keeps the server's environment file off the server
 *   too, since the database holds values encrypted with ENCRYPTION_KEY.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { gameHeaderSamples } from '@zappyo/test-fixtures';

import { CHECK_GAME_KEY_PREFIX } from '../prod-check/plan.js';

export const BACKUP_CHECK_PROJECT = 'zappyo-backup-check';
export const RESTORE_CHECK_PROJECT = 'zappyo-backup-check-restore';
export const BACKUP_CHECK_IMAGE_REPOSITORY = 'zappyo-backup-check';
export const BACKUP_CHECK_IMAGES = ['web', 'admin', 'api', 'worker', 'migrate', 'backup'] as const;
export type BackupCheckImage = (typeof BACKUP_CHECK_IMAGES)[number];

/** The off-server stand-in: its network, container, bucket and the folder the stack writes under. */
export const OFFSITE = {
  network: 'zappyo-backup-check-offsite',
  container: 'zappyo-backup-check-offsite-store',
  bucket: 'zappyo-offsite',
  prefix: 'backup-check',
} as const;

/** Not the production-stack check's subnet, so a stack it kept (`--keep`) does not block this one. */
export const BACKUP_CHECK_EDGE_SUBNET = '10.213.78.0/24';
export const BACKUP_CHECK_PROXY_ADDRESS = '10.213.78.10';

/** Where the worker finds the marker (docker-compose.prod.yml, OPERATIONS_BACKUP_MARKER_PATH). */
export const MARKER_PATH = '/var/lib/zappyo-backup/last-success';

export function backupCheckImageTag(image: BackupCheckImage): string {
  return `${BACKUP_CHECK_IMAGE_REPOSITORY}/${image}:local`;
}

/**
 * The environment file of both stacks: the production-stack check's values with this check's images and
 * edge network, and the backup settings that point at the stand-in.
 */
export function backupCheckEnvironment(options: {
  base: Readonly<Record<string, string>>;
  ageRecipient: string;
  offsiteKey: { id: string; secret: string };
}): Record<string, string> {
  return {
    ...options.base,
    ZAPPYO_IMAGE_REPOSITORY: BACKUP_CHECK_IMAGE_REPOSITORY,
    ZAPPYO_IMAGE_TAG: 'local',
    ZAPPYO_EDGE_SUBNET: BACKUP_CHECK_EDGE_SUBNET,
    ZAPPYO_PROXY_ADDRESS: BACKUP_CHECK_PROXY_ADDRESS,
    BACKUP_CHECK_OFFSITE_NETWORK: OFFSITE.network,
    BACKUP_AGE_RECIPIENTS: options.ageRecipient,
    BACKUP_S3_ENDPOINT: `http://${OFFSITE.container}:3900`,
    BACKUP_S3_REGION: 'garage',
    BACKUP_S3_BUCKET: OFFSITE.bucket,
    BACKUP_S3_PREFIX: OFFSITE.prefix,
    BACKUP_S3_ACCESS_KEY_ID: options.offsiteKey.id,
    BACKUP_S3_SECRET_ACCESS_KEY: options.offsiteKey.secret,
  };
}

/**
 * `docker compose` with one of the check's projects, its files and the environment file. No profile: `up`
 * must not start the backup service, and `run backup` starts it without one.
 */
export function backupCheckComposeArguments(options: {
  project: string;
  envFile: string;
}): string[] {
  return [
    'compose',
    '-p',
    options.project,
    '-f',
    'docker-compose.prod.yml',
    '-f',
    'infrastructure/backup/check/compose.backup-check.yml',
    '--env-file',
    options.envFile,
  ];
}

/** The public key in `age-keygen` output (`# public key: age1…`). */
export function publicKeyOf(ageKeygenOutput: string): string {
  const match = /^# public key: (age1[0-9a-z]+)$/m.exec(ageKeygenOutput);
  if (match?.[1] === undefined) {
    throw new Error('age-keygen printed no public key.');
  }
  return match[1];
}

export interface StoredFile {
  bucket: 'games' | 'media';
  key: string;
  base64: string;
  contentType: string;
  contentEncoding?: string;
  cacheControl?: string;
}

export interface BackupCheckData {
  /** A published game whose active build is the files below. */
  game: { id: string; gameKey: string; buildId: string; pageText: string };
  /** A processed media variant, public through the assets host. */
  mediaKey: string;
  /** The audit entries the check writes; the restore must bring every one back. */
  auditSummaries: string[];
  files: StoredFile[];
}

const base64Of = (text: string): string => Buffer.from(text).toString('base64');

/** A version 7 UUID, the only kind of id the API accepts (`IdSchema`): 48 bits of time, then random bits. */
export function uuidV7(now: number = Date.now()): string {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(now, 0, 6);
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f);
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f);
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

/** The data the check puts in the first stack: storage files and their database rows. */
export function backupCheckData(): BackupCheckData {
  const gameKey = `${CHECK_GAME_KEY_PREFIX}b${randomBytes(5).toString('hex')}`;
  const buildId = uuidV7();
  const prefix = `games/${gameKey}/builds/${buildId}`;
  const pageText = `Restored game ${randomBytes(4).toString('hex')}`;
  const mediaKey = `media/${randomUUID()}/card-320.webp`;
  return {
    game: { id: uuidV7(), gameKey, buildId, pageText },
    mediaKey,
    auditSummaries: [1, 2, 3].map((index) => `Backup check entry ${String(index)}`),
    files: [
      {
        bucket: 'games',
        key: `${prefix}/index.html`,
        base64: base64Of(`<!doctype html><title>${pageText}</title><p>${pageText}</p>`),
        contentType: 'text/html; charset=utf-8',
        cacheControl: 'public, max-age=60',
      },
      // The samples of every kind of game file; the restored ones go through game-headers.integration.test.ts.
      ...gameHeaderSamples().map((sample) => ({
        bucket: 'games' as const,
        key: `${prefix}/${sample.path}`,
        base64: Buffer.from(sample.data).toString('base64'),
        contentType: sample.contentType,
        ...(sample.contentEncoding === undefined
          ? {}
          : { contentEncoding: sample.contentEncoding }),
        cacheControl: sample.cacheControl,
      })),
      {
        bucket: 'media',
        key: mediaKey,
        base64: base64Of('RIFF-backup-check-webp'),
        contentType: 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    ],
  };
}

const quote = (value: string): string => `'${value.replaceAll("'", "''")}'`;

/**
 * A game with a ready build, published once the build is active (a published game must be playable), and
 * the audit entries; one transaction.
 */
export function seedSql(data: BackupCheckData): string {
  const { game } = data;
  const audit = data.auditSummaries
    .map(
      (summary, index) =>
        `(gen_random_uuid(), 'backup-check.seed', 'game', ${quote(game.id)}, ${quote(summary)}, ` +
        `'{"entry": ${String(index + 1)}}'::jsonb, now())`,
    )
    .join(',\n  ');
  return `BEGIN;
INSERT INTO games (id, game_key, slug, title, status, integration_method, updated_at)
VALUES (${quote(game.id)}, ${quote(game.gameKey)}, ${quote(`backup-check-${game.gameKey}`)}, ${quote(game.pageText)},
  'DRAFT', 'ZIP_UPLOAD', now());
INSERT INTO game_builds (id, game_id, version_number, status, storage_prefix, entry_point, processed_at, activated_at, updated_at)
VALUES (${quote(game.buildId)}, ${quote(game.id)}, 1, 'READY', ${quote(`games/${game.gameKey}/builds/${game.buildId}`)},
  'index.html', now(), now(), now());
UPDATE games SET active_build_id = ${quote(game.buildId)}, status = 'PUBLISHED', published_at = now()
WHERE id = ${quote(game.id)};
INSERT INTO audit_logs (id, action, entity_type, entity_id, summary, details, created_at) VALUES
  ${audit};
COMMIT;`;
}

/**
 * What must come back unchanged: the audit log up to `cutoff` (rows the running stack writes later are not
 * in the backup), the games and their builds (identity and state, not the scores a job recomputes), the
 * analytics partitions, the applied migrations and the triggers that keep the audit log append-only.
 * One line of `name=value` pairs, so two runs compare as text.
 */
export function fingerprintSql(cutoff: string): string {
  const before = `created_at < ${quote(cutoff)}::timestamptz`;
  return `SELECT concat_ws(' ',
  'audit=' || (SELECT count(*) FROM audit_logs WHERE ${before}),
  'auditDigest=' || (SELECT md5(coalesce(string_agg(id::text || action || summary || coalesce(details::text, '') || created_at::text, ',' ORDER BY id), '')) FROM audit_logs WHERE ${before}),
  'games=' || (SELECT md5(coalesce(string_agg(id::text || game_key || status::text || coalesce(active_build_id::text, ''), ',' ORDER BY id), '')) FROM games),
  'builds=' || (SELECT md5(coalesce(string_agg(id::text || status::text || storage_prefix, ',' ORDER BY id), '')) FROM game_builds),
  'partitions=' || (SELECT count(*) FROM pg_inherits),
  'migrations=' || (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL),
  'auditTriggers=' || (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'audit_logs'::regclass AND NOT tgisinternal))`;
}

/** The differences between two fingerprints, one line per value. */
export function fingerprintProblems(before: string, after: string): string[] {
  const valuesOf = (line: string): Map<string, string> =>
    new Map(
      line
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((pair) => {
          const at = pair.indexOf('=');
          return [pair.slice(0, at), pair.slice(at + 1)] as const;
        }),
    );
  const expected = valuesOf(before);
  const actual = valuesOf(after);
  if (expected.size === 0) {
    return ['the first stack gave no fingerprint'];
  }
  return [...expected].flatMap(([name, value]) =>
    actual.get(name) === value
      ? []
      : [`${name}: ${value} before the backup, ${actual.get(name) ?? 'nothing'} after the restore`],
  );
}

/** Storage headers a restored file must not show to players (`x-amz-*` from Garage or from rclone). */
export function leakedStorageHeaders(headers: Readonly<Record<string, unknown>>): string[] {
  return Object.keys(headers)
    .filter((name) => name.toLowerCase().startsWith('x-amz-'))
    .sort();
}
