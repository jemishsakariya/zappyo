import { GAME_STATUSES, PUBLISH_REQUIREMENT_KEYS, type GameStatus } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  changesPublishedState,
  findMissingPublishRequirements,
  hasVisibleText,
  nextStatus,
  PUBLICATION_ACTIONS,
  type PublicationAction,
  type PublishFacts,
} from './games.publish-rules.js';

/** Every allowed move; anything not listed must be refused. */
const ALLOWED: ReadonlyArray<[PublicationAction, GameStatus, GameStatus]> = [
  ['submitForReview', 'DRAFT', 'IN_REVIEW'],
  ['publish', 'DRAFT', 'PUBLISHED'],
  ['publish', 'IN_REVIEW', 'PUBLISHED'],
  ['publish', 'SCHEDULED', 'PUBLISHED'],
  ['publish', 'HIDDEN', 'PUBLISHED'],
  ['publish', 'ARCHIVED', 'PUBLISHED'],
  ['schedule', 'DRAFT', 'SCHEDULED'],
  ['schedule', 'IN_REVIEW', 'SCHEDULED'],
  ['schedule', 'SCHEDULED', 'SCHEDULED'],
  ['schedule', 'HIDDEN', 'SCHEDULED'],
  ['schedule', 'ARCHIVED', 'SCHEDULED'],
  ['cancelSchedule', 'SCHEDULED', 'DRAFT'],
  ['unpublish', 'PUBLISHED', 'HIDDEN'],
  ['archive', 'DRAFT', 'ARCHIVED'],
  ['archive', 'IN_REVIEW', 'ARCHIVED'],
  ['archive', 'SCHEDULED', 'ARCHIVED'],
  ['archive', 'PUBLISHED', 'ARCHIVED'],
  ['archive', 'HIDDEN', 'ARCHIVED'],
];

describe('nextStatus', () => {
  it.each(ALLOWED)('allows %s from %s, leading to %s', (action, from, to) => {
    expect(nextStatus(action, from)).toBe(to);
  });

  const refused = PUBLICATION_ACTIONS.flatMap((action) =>
    GAME_STATUSES.filter(
      (status) => !ALLOWED.some(([allowed, from]) => allowed === action && from === status),
    ).map((status): [PublicationAction, GameStatus] => [action, status]),
  );

  it('refuses every other move', () => {
    expect(refused).toHaveLength(
      PUBLICATION_ACTIONS.length * GAME_STATUSES.length - ALLOWED.length,
    );
    expect(refused).toContainEqual(['publish', 'PUBLISHED']);
    expect(refused).toContainEqual(['unpublish', 'HIDDEN']);
    expect(refused).toContainEqual(['archive', 'ARCHIVED']);
  });

  it.each(refused)('refuses %s from %s', (action, from) => {
    expect(nextStatus(action, from)).toBeNull();
  });
});

describe('changesPublishedState', () => {
  it('is true only for moves into or out of PUBLISHED', () => {
    expect(changesPublishedState('DRAFT', 'PUBLISHED')).toBe(true);
    expect(changesPublishedState('PUBLISHED', 'HIDDEN')).toBe(true);
    expect(changesPublishedState('PUBLISHED', 'ARCHIVED')).toBe(true);
    expect(changesPublishedState('DRAFT', 'ARCHIVED')).toBe(false);
    expect(changesPublishedState('SCHEDULED', 'DRAFT')).toBe(false);
    expect(changesPublishedState('PUBLISHED', 'PUBLISHED')).toBe(false);
  });
});

describe('hasVisibleText', () => {
  it('ignores tags, spaces and non-breaking spaces', () => {
    expect(hasVisibleText('')).toBe(false);
    expect(hasVisibleText('<p></p>')).toBe(false);
    expect(hasVisibleText('<p> &nbsp; &#160;&#xA0;</p><br>')).toBe(false);
    expect(hasVisibleText('<p><strong>Race</strong></p>')).toBe(true);
    expect(hasVisibleText('plain')).toBe(true);
  });
});

const READY: PublishFacts = {
  title: 'Car Racing',
  slug: 'car-racing',
  shortDescription: 'Race cars.',
  longDescriptionHtml: '<p>Race cars around the track.</p>',
  primaryCategoryId: 'category-1',
  categoryIds: ['category-2', 'category-1'],
  licenseInfo: 'Licensed from the developer.',
  isLicenseConfirmed: true,
  readyMediaRoles: ['ICON', 'THUMBNAIL', 'SCREENSHOT'],
  integrationMethod: 'ZIP_UPLOAD',
  activeBuild: { isReady: true, hasFiles: true },
  externalUrl: null,
  externalCheckStatus: null,
  supportedDevices: ['DESKTOP'],
  hasRuntimeConfig: true,
};

describe('findMissingPublishRequirements', () => {
  it('finds nothing missing for a complete game', () => {
    expect(findMissingPublishRequirements(READY)).toEqual([]);
  });

  it('lists everything, in checklist order, for an empty draft', () => {
    expect(
      findMissingPublishRequirements({
        title: ' ',
        slug: '',
        shortDescription: '',
        longDescriptionHtml: '',
        primaryCategoryId: null,
        categoryIds: [],
        licenseInfo: '',
        isLicenseConfirmed: false,
        readyMediaRoles: [],
        integrationMethod: 'ZIP_UPLOAD',
        activeBuild: null,
        externalUrl: null,
        externalCheckStatus: null,
        supportedDevices: [],
        hasRuntimeConfig: false,
      }),
    ).toEqual([...PUBLISH_REQUIREMENT_KEYS]);
  });

  const SINGLE_GAPS: ReadonlyArray<[string, Partial<PublishFacts>, string]> = [
    ['a blank title', { title: '   ' }, 'title'],
    ['an empty slug', { slug: '' }, 'slug'],
    ['a blank short description', { shortDescription: ' \n' }, 'shortDescription'],
    [
      'a long description without text',
      { longDescriptionHtml: '<p>&nbsp;</p>' },
      'longDescription',
    ],
    ['no primary category', { primaryCategoryId: null }, 'primaryCategory'],
    [
      'a primary category the game is not in',
      { primaryCategoryId: 'category-9' },
      'primaryCategory',
    ],
    ['blank licence information', { licenseInfo: ' ' }, 'licenseInfo'],
    ['an unticked licence confirmation', { isLicenseConfirmed: false }, 'licenseConfirmed'],
    ['no ready icon', { readyMediaRoles: ['THUMBNAIL'] }, 'icon'],
    ['no ready thumbnail', { readyMediaRoles: ['ICON', 'FEATURED'] }, 'thumbnail'],
    ['no active build', { activeBuild: null }, 'activeBuild'],
    [
      'an active build that is not ready',
      { activeBuild: { isReady: false, hasFiles: true } },
      'activeBuild',
    ],
    [
      'an active build whose files were deleted',
      { activeBuild: { isReady: true, hasFiles: false } },
      'activeBuild',
    ],
    ['no supported devices', { supportedDevices: [] }, 'supportedDevices'],
    ['a game configuration never saved', { hasRuntimeConfig: false }, 'orientation'],
  ];

  it.each(SINGLE_GAPS)('reports %s by name', (_name, change, key) => {
    expect(findMissingPublishRequirements({ ...READY, ...change })).toEqual([key]);
  });

  it('accepts an external game with a checked URL and no build', () => {
    const external: PublishFacts = {
      ...READY,
      integrationMethod: 'EXTERNAL_URL',
      activeBuild: null,
      externalUrl: 'https://games.example.com/play/1',
      externalCheckStatus: 'VALID',
    };
    expect(findMissingPublishRequirements(external)).toEqual([]);
    for (const status of ['INVALID', 'UNREACHABLE', null] as const) {
      expect(findMissingPublishRequirements({ ...external, externalCheckStatus: status })).toEqual([
        'activeBuild',
      ]);
    }
    expect(findMissingPublishRequirements({ ...external, externalUrl: null })).toEqual([
      'activeBuild',
    ]);
    // A ready build does not stand in for the URL of an external game.
    expect(
      findMissingPublishRequirements({
        ...external,
        externalCheckStatus: null,
        activeBuild: { isReady: true, hasFiles: true },
      }),
    ).toEqual(['activeBuild']);
  });

  it('does not accept a checked URL in place of a build for an uploaded game', () => {
    expect(
      findMissingPublishRequirements({
        ...READY,
        activeBuild: null,
        externalUrl: 'https://games.example.com/play/1',
        externalCheckStatus: 'VALID',
      }),
    ).toEqual(['activeBuild']);
  });
});
