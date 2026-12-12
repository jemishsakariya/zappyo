import { GAME_MEDIA_ROLES, type MediaAssetSummary } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { sampleAdminGame } from '@/test/game-samples';

import {
  IMAGE_RULES,
  imageHint,
  mediaBody,
  mediaValuesOf,
  SINGLE_IMAGE_ROLES,
  type GameMediaValues,
} from './game-media';

function image(id: string, kind: MediaAssetSummary['kind'] = 'IMAGE'): MediaAssetSummary {
  return {
    id,
    kind,
    status: 'READY',
    url: `https://assets.example.test/media/${id}/1280.webp`,
    width: 1280,
    height: 720,
    altText: '',
  };
}

const ICON = image('01900000-0000-7000-8000-0000000000c1');
const SHOT_A = image('01900000-0000-7000-8000-0000000000c2');
const SHOT_B = image('01900000-0000-7000-8000-0000000000c3');
const GIF = image('01900000-0000-7000-8000-0000000000c4', 'GIF');
const SOCIAL = image('01900000-0000-7000-8000-0000000000c5');
const UPDATED_AT = '2026-12-01T10:00:00.000Z';

const GAME = sampleAdminGame({
  media: [
    { role: 'SCREENSHOT', sortOrder: 1, asset: SHOT_B },
    { role: 'SOCIAL', sortOrder: 0, asset: SOCIAL },
    { role: 'ICON', sortOrder: 0, asset: ICON },
    { role: 'SCREENSHOT', sortOrder: 0, asset: SHOT_A },
    { role: 'PREVIEW_VIDEO', sortOrder: 0, asset: GIF },
  ],
});

describe('mediaValuesOf', () => {
  it('reads each image of the game, and the screenshots in their order', () => {
    expect(mediaValuesOf(GAME)).toEqual({
      ICON,
      THUMBNAIL: null,
      FEATURED: null,
      BANNER: null,
      PREVIEW_VIDEO: GIF,
      screenshots: [SHOT_A, SHOT_B],
    });
    expect(mediaValuesOf(sampleAdminGame())).toEqual({
      ICON: null,
      THUMBNAIL: null,
      FEATURED: null,
      BANNER: null,
      PREVIEW_VIDEO: null,
      screenshots: [],
    });
  });
});

describe('mediaBody', () => {
  it('sends every image, the screenshots in order, and the version it was made from', () => {
    const values: GameMediaValues = {
      ...mediaValuesOf(GAME),
      THUMBNAIL: SHOT_A,
      screenshots: [SHOT_B, SHOT_A],
    };
    expect(mediaBody(values, GAME, UPDATED_AT)).toEqual({
      items: [
        { role: 'ICON', mediaAssetId: ICON.id },
        { role: 'THUMBNAIL', mediaAssetId: SHOT_A.id },
        { role: 'PREVIEW_VIDEO', mediaAssetId: GIF.id },
        { role: 'SCREENSHOT', mediaAssetId: SHOT_B.id },
        { role: 'SCREENSHOT', mediaAssetId: SHOT_A.id },
        { role: 'SOCIAL', mediaAssetId: SOCIAL.id },
      ],
      updatedAt: UPDATED_AT,
    });
  });

  it('leaves out what was removed, but keeps the social image this tab does not show', () => {
    const values: GameMediaValues = { ...mediaValuesOf(GAME), ICON: null, screenshots: [] };
    expect(mediaBody(values, GAME, UPDATED_AT).items).toEqual([
      { role: 'PREVIEW_VIDEO', mediaAssetId: GIF.id },
      { role: 'SOCIAL', mediaAssetId: SOCIAL.id },
    ]);
  });
});

describe('the image rules', () => {
  it('covers every role but the social image, which the SEO tab sets', () => {
    expect([...SINGLE_IMAGE_ROLES, 'SCREENSHOT', 'SOCIAL'].sort()).toEqual(
      [...GAME_MEDIA_ROLES].sort(),
    );
    expect(Object.keys(IMAGE_RULES).sort()).toEqual([...SINGLE_IMAGE_ROLES, 'SCREENSHOT'].sort());
  });

  it('takes a GIF for the preview and still images for the rest', () => {
    expect(IMAGE_RULES.PREVIEW_VIDEO.kind).toBe('GIF');
    for (const role of ['ICON', 'THUMBNAIL', 'FEATURED', 'BANNER', 'SCREENSHOT'] as const) {
      expect(IMAGE_RULES[role].kind, role).toBe('IMAGE');
    }
  });

  it('says the shape, the smallest size and the use in one hint', () => {
    expect(imageHint(IMAGE_RULES.ICON)).toBe(
      "A square image, at least 512 × 512 pixels. Shown beside the game's name and on its player. Needed to publish.",
    );
    expect(imageHint(IMAGE_RULES.FEATURED)).toBe(
      'A 16:9 image, at least 1,280 × 720 pixels. Shown large when the home page features the game.',
    );
    expect(IMAGE_RULES.SCREENSHOT.minSize.eitherWay).toBe(true);
  });
});
