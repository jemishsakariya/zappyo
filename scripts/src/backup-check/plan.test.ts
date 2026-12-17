import { describe, expect, it } from 'vitest';

import {
  BACKUP_CHECK_EDGE_SUBNET,
  backupCheckComposeArguments,
  backupCheckData,
  backupCheckEnvironment,
  fingerprintProblems,
  fingerprintSql,
  leakedStorageHeaders,
  OFFSITE,
  publicKeyOf,
  seedSql,
  uuidV7,
} from './plan.js';
import { CHECK_EDGE_SUBNET } from '../prod-check/plan.js';

describe('the backup check settings', () => {
  it('point the backup at the stand-in and keep every other value of the base', () => {
    const environment = backupCheckEnvironment({
      base: { POSTGRES_PASSWORD: 'p', ZAPPYO_IMAGE_REPOSITORY: 'zappyo-check' },
      ageRecipient: 'age1abc',
      offsiteKey: { id: 'GKid', secret: 'secret' },
    });

    expect(environment).toMatchObject({
      POSTGRES_PASSWORD: 'p',
      ZAPPYO_IMAGE_REPOSITORY: 'zappyo-backup-check',
      BACKUP_AGE_RECIPIENTS: 'age1abc',
      BACKUP_S3_ENDPOINT: `http://${OFFSITE.container}:3900`,
      BACKUP_S3_BUCKET: OFFSITE.bucket,
      BACKUP_S3_ACCESS_KEY_ID: 'GKid',
      BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
      BACKUP_CHECK_OFFSITE_NETWORK: OFFSITE.network,
    });
  });

  it('use an edge network apart from the production-stack check’s', () => {
    expect(BACKUP_CHECK_EDGE_SUBNET).not.toBe(CHECK_EDGE_SUBNET);
  });

  it('run Compose with the check’s project and override, without the backup profile', () => {
    expect(backupCheckComposeArguments({ project: 'p', envFile: '/tmp/e' })).toEqual([
      'compose',
      '-p',
      'p',
      '-f',
      'docker-compose.prod.yml',
      '-f',
      'infrastructure/backup/check/compose.backup-check.yml',
      '--env-file',
      '/tmp/e',
    ]);
  });

  it('read the public key from age-keygen output and refuse output without one', () => {
    const output =
      '# created: 2026-12-17T10:00:00Z\n# public key: age1qyqszqgpqyqszqgp\nAGE-SECRET-KEY-1X\n';

    expect(publicKeyOf(output)).toBe('age1qyqszqgpqyqszqgp');
    expect(() => publicKeyOf('AGE-SECRET-KEY-1X')).toThrow('no public key');
  });
});

describe('the backup check data', () => {
  it('stores the game page, every header sample and a media file under the build', () => {
    const data = backupCheckData();
    const prefix = `games/${data.game.gameKey}/builds/${data.game.buildId}/`;

    expect(data.game.gameKey).toMatch(/^[a-z0-9]+$/);
    expect(data.files.find((file) => file.key === `${prefix}index.html`)).toBeDefined();
    expect(data.files.filter((file) => file.bucket === 'games').length).toBeGreaterThan(2);
    expect(data.files.every((file) => file.bucket === 'media' || file.key.startsWith(prefix))).toBe(
      true,
    );
    expect(data.files.find((file) => file.bucket === 'media')?.key).toBe(data.mediaKey);
  });

  it('publish the game with its build active and write the audit entries in one transaction', () => {
    const data = backupCheckData();
    const statement = seedSql(data);

    expect(statement.startsWith('BEGIN;')).toBe(true);
    expect(statement.trim().endsWith('COMMIT;')).toBe(true);
    expect(statement).toContain("'PUBLISHED'");
    expect(statement).toContain("'READY'");
    expect(statement).toContain(
      `active_build_id = '${data.game.buildId}', status = 'PUBLISHED', published_at = now()`,
    );
    expect(statement.match(/'backup-check\.seed'/g)).toHaveLength(data.auditSummaries.length);
  });

  it('quote values so a quote in them cannot end the string', () => {
    const data = backupCheckData();
    const statement = seedSql({ ...data, auditSummaries: ["it's"] });

    expect(statement).toContain("'it''s'");
  });

  it('compare the audit log only up to the cutoff', () => {
    expect(fingerprintSql('2026-12-17T10:00:00Z')).toContain(
      "created_at < '2026-12-17T10:00:00Z'::timestamptz",
    );
  });
});

describe('uuidV7', () => {
  it('makes version 7 ids that start with the time', () => {
    const id = uuidV7(Date.UTC(2026, 11, 17));

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id.replaceAll('-', '').slice(0, 12)).toBe(
      Date.UTC(2026, 11, 17).toString(16).padStart(12, '0'),
    );
    expect(uuidV7()).not.toBe(uuidV7());
  });

  it('are the ids of the seeded game and build', () => {
    const { game } = backupCheckData();

    expect(game.id.charAt(14)).toBe('7');
    expect(game.buildId.charAt(14)).toBe('7');
  });
});

describe('fingerprintProblems', () => {
  it('finds nothing when every value matches', () => {
    expect(fingerprintProblems('audit=3 games=abc', 'audit=3 games=abc\n')).toEqual([]);
  });

  it('names every value that changed or is missing', () => {
    expect(fingerprintProblems('audit=3 games=abc partitions=4', 'audit=2 games=abc')).toEqual([
      'audit: 3 before the backup, 2 after the restore',
      'partitions: 4 before the backup, nothing after the restore',
    ]);
  });

  it('fails when the first stack gave no fingerprint', () => {
    expect(fingerprintProblems('', 'audit=3')).toEqual(['the first stack gave no fingerprint']);
  });
});

describe('leakedStorageHeaders', () => {
  it('lists the storage headers a player would see', () => {
    expect(
      leakedStorageHeaders({
        'content-type': 'text/html',
        'x-amz-meta-mtime': '1',
        'X-Amz-Request-Id': 'r',
      }),
    ).toEqual(['X-Amz-Request-Id', 'x-amz-meta-mtime']);
  });
});
