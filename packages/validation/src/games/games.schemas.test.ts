import { describe, expect, it } from 'vitest';

import { checkContract, type ContractCase } from '../../test/contract-checks.js';
import {
  BulkGamesBodySchema,
  BulkGamesResultSchema,
  CreateGameBodySchema,
  DisableGameBodySchema,
  ListGamesQuerySchema,
  OrderGamesBodySchema,
  PutExternalSourceBodySchema,
  PutGameMediaBodySchema,
  ScheduleGameBodySchema,
  UpdateGameBodySchema,
} from './games.schemas.js';

const ID_A = '0190f0f0-0000-7000-8000-00000000000a';
const ID_B = '0190f0f0-0000-7000-8000-00000000000b';
const LOADED_AT = '2026-12-06T10:00:00.000Z';

const CASES: ContractCase[] = [
  {
    name: 'create',
    schema: CreateGameBodySchema,
    valid: { title: 'Car Racing', integrationMethod: 'ZIP_UPLOAD' },
    longField: 'title',
    enumField: 'integrationMethod',
  },
  {
    name: 'update',
    schema: UpdateGameBodySchema,
    valid: {
      title: 'Car Racing',
      shortDescription: 'Race the clock.',
      longDescriptionHtml: '<p>Fast.</p>',
      controls: [{ key: 'Arrow keys', action: 'Steer' }],
      categoryIds: [ID_A, ID_B],
      primaryCategoryId: ID_A,
      tagIds: [ID_B],
      developerWebsite: 'https://studio.example',
      language: 'pt-BR',
      ageClassification: 'CHILD_DIRECTED',
      supportedDevices: ['DESKTOP', 'PHONE'],
      releasedAt: '2026-11-30',
      updatedAt: LOADED_AT,
    },
    longField: 'longDescriptionHtml',
    enumField: 'ageClassification',
  },
  {
    name: 'media',
    schema: PutGameMediaBodySchema,
    valid: { items: [{ role: 'ICON', mediaAssetId: ID_A }], updatedAt: LOADED_AT },
  },
  {
    name: 'external source',
    schema: PutExternalSourceBodySchema,
    valid: { externalUrl: 'https://games.example/play/1', updatedAt: LOADED_AT },
    longField: 'externalUrl',
  },
  { name: 'schedule', schema: ScheduleGameBodySchema, valid: { publishAt: LOADED_AT } },
  {
    name: 'disable',
    schema: DisableGameBodySchema,
    valid: { reason: 'Broken' },
    longField: 'reason',
  },
  { name: 'order', schema: OrderGamesBodySchema, valid: { orderedGameIds: [ID_A, ID_B] } },
  {
    name: 'bulk',
    schema: BulkGamesBodySchema,
    valid: { action: 'PUBLISH', gameIds: [ID_A] },
    enumField: 'action',
  },
];

describe('game contracts', () => {
  it.each(CASES)(
    '$name: accepts a valid body and refuses unknown keys, long text and bad enums',
    (contract) => {
      checkContract(contract);
    },
  );

  it('needs a change besides updatedAt, and refuses fields that have their own routes', () => {
    expect(UpdateGameBodySchema.safeParse({ updatedAt: LOADED_AT }).success).toBe(false);
    for (const field of ['status', 'gameKey', 'externalUrl', 'isDisabled', 'activeBuildId']) {
      expect(
        UpdateGameBodySchema.safeParse({ [field]: 'x', updatedAt: LOADED_AT }).success,
        field,
      ).toBe(false);
    }
  });

  it('refuses plain http, a repeated device and a bad language code', () => {
    const base = { updatedAt: LOADED_AT };
    expect(
      UpdateGameBodySchema.safeParse({ ...base, developerWebsite: 'http://a.example' }).success,
    ).toBe(false);
    expect(
      UpdateGameBodySchema.safeParse({ ...base, supportedDevices: ['PHONE', 'PHONE'] }).success,
    ).toBe(false);
    expect(UpdateGameBodySchema.safeParse({ ...base, language: 'English' }).success).toBe(false);
    expect(
      PutExternalSourceBodySchema.safeParse({
        externalUrl: 'http://a.example',
        updatedAt: LOADED_AT,
      }).success,
    ).toBe(false);
    // An external address is a game edit: without the version it was loaded at, it is refused.
    expect(
      PutExternalSourceBodySchema.safeParse({ externalUrl: 'https://a.example' }).success,
    ).toBe(false);
  });

  it('allows one asset per single role and up to 20 screenshots', () => {
    const icon = { role: 'ICON', mediaAssetId: ID_A };
    // A media save is a game edit: it says which version of the game it was made from.
    expect(PutGameMediaBodySchema.safeParse({ items: [icon] }).success).toBe(false);
    expect(
      PutGameMediaBodySchema.safeParse({ items: [icon, icon], updatedAt: LOADED_AT }).success,
    ).toBe(false);
    const screenshots = (count: number) =>
      Array.from({ length: count }, () => ({ role: 'SCREENSHOT', mediaAssetId: ID_B }));
    expect(
      PutGameMediaBodySchema.safeParse({ items: [icon, ...screenshots(20)], updatedAt: LOADED_AT })
        .success,
    ).toBe(true);
    expect(
      PutGameMediaBodySchema.safeParse({ items: screenshots(21), updatedAt: LOADED_AT }).success,
    ).toBe(false);
  });

  it('needs a category for SET_CATEGORY and at most 100 games per bulk request', () => {
    expect(BulkGamesBodySchema.safeParse({ action: 'SET_CATEGORY', gameIds: [ID_A] }).success).toBe(
      false,
    );
    expect(
      BulkGamesBodySchema.safeParse({ action: 'SET_CATEGORY', gameIds: [ID_A], categoryId: ID_B })
        .success,
    ).toBe(true);
    const tooMany = Array.from(
      { length: 101 },
      (_, index) => `0190f0f0-0000-7000-8000-${String(index).padStart(12, '0')}`,
    );
    expect(BulkGamesBodySchema.safeParse({ action: 'DELETE', gameIds: tooMany }).success).toBe(
      false,
    );
  });

  it('answers a bulk request per game, with a known error code and its details', () => {
    const refused = {
      gameId: ID_A,
      isSuccess: false,
      error: {
        code: 'GAME_NOT_READY',
        message: 'This game is not ready to publish.',
        details: { isReady: false, missing: ['icon'] },
      },
    };
    expect(BulkGamesResultSchema.parse({ data: [refused] }).data[0]?.error?.details).toEqual({
      isReady: false,
      missing: ['icon'],
    });
    expect(
      BulkGamesResultSchema.safeParse({
        data: [{ ...refused, error: { code: 'NOT_A_CODE', message: 'No.' } }],
      }).success,
    ).toBe(false);
  });

  it('lists with allowlisted filters and sorts', () => {
    expect(ListGamesQuerySchema.parse({})).toMatchObject({
      deleted: 'exclude',
      sort: '-updatedAt',
    });
    expect(ListGamesQuerySchema.parse({ status: 'DRAFT', sort: 'title' })).toMatchObject({
      status: 'DRAFT',
      sort: 'title',
    });
    expect(ListGamesQuerySchema.safeParse({ sort: 'gameKey' }).success).toBe(false);
    expect(ListGamesQuerySchema.safeParse({ status: 'LIVE' }).success).toBe(false);
  });

  it('filters by the featured flag, given as true or false', () => {
    expect(ListGamesQuerySchema.parse({ featured: 'true' }).featured).toBe('true');
    expect(ListGamesQuerySchema.parse({ featured: 'false' }).featured).toBe('false');
    expect(ListGamesQuerySchema.safeParse({ featured: 'yes' }).success).toBe(false);
  });
});
