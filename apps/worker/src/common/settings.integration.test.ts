/**
 * P7-BE-10 and P7-BE-11: the worker's one settings reader against a real database — a group never saved
 * reads as its defaults, a saved group over its defaults, a stored value that no longer fits falls back to
 * the defaults; feature flags read the same way and an unknown flag is refused.
 */
import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { beforeEach, describe, expect, it } from 'vitest';

import { useTestDatabase } from '#test/helpers/test-database.js';

import { isFeatureEnabled, readSettings } from './settings.js';

const database = useTestDatabase();

async function store(groupKey: string, value: object): Promise<void> {
  await database.client.siteSetting.upsert({
    where: { groupKey },
    create: { groupKey, value },
    update: { value },
  });
}

beforeEach(async () => {
  await database.client.siteSetting.deleteMany();
});

describe('readSettings', () => {
  it('reads a group never saved as its defaults', async () => {
    expect(await readSettings(database.client, 'uploads')).toEqual(SETTINGS_DEFAULTS.uploads);
    expect(await readSettings(database.client, 'games')).toEqual(SETTINGS_DEFAULTS.games);
  });

  it('puts the saved values over the defaults, so a group saved before a new field still reads', async () => {
    await store('games', { keptInactiveBuilds: 7 });
    expect(await readSettings(database.client, 'games')).toEqual({
      ...SETTINGS_DEFAULTS.games,
      keptInactiveBuilds: 7,
    });
  });

  it('falls back to the defaults when the stored values no longer fit the group', async () => {
    await store('submissions', { ...SETTINGS_DEFAULTS.submissions, maxZipSizeMb: -1 });
    expect(await readSettings(database.client, 'submissions')).toEqual(
      SETTINGS_DEFAULTS.submissions,
    );
  });
});

describe('isFeatureEnabled', () => {
  it('is on for every flag never saved, and follows a saved flag', async () => {
    expect(await isFeatureEnabled(database.client, 'ratings')).toBe(true);
    await store('features', { ...SETTINGS_DEFAULTS.features, favorites: false });
    expect(await isFeatureEnabled(database.client, 'favorites')).toBe(false);
    expect(await isFeatureEnabled(database.client, 'gameReports')).toBe(true);
  });

  it('refuses a flag that does not exist', async () => {
    await expect(isFeatureEnabled(database.client, 'comments')).rejects.toThrow(
      'There is no feature flag named "comments".',
    );
  });
});
