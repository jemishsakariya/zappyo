import { describe, expect, it } from 'vitest';

import {
  acceptFor,
  fileRefusal,
  formatFileSize,
  imageTypesText,
  rulesText,
  screenshotCountRefusal,
  type FileLimits,
} from './file-checks';

const MIB = 1024 * 1024;

/** The settings' defaults (decision 0028 section 3). */
const LIMITS: FileLimits = {
  maxZipBytes: 500 * MIB,
  maxImageBytes: 5 * MIB,
  maxScreenshots: 8,
  imageMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
};

describe('formatFileSize', () => {
  it('counts in units of 1,024 with at most one decimal', () => {
    expect(formatFileSize(0)).toBe('0 bytes');
    expect(formatFileSize(1)).toBe('1 byte');
    expect(formatFileSize(1023)).toBe('1023 bytes');
    expect(formatFileSize(820 * 1024)).toBe('820 KB');
    expect(formatFileSize(5 * MIB)).toBe('5 MB');
    expect(formatFileSize(4.55 * MIB)).toBe('4.6 MB');
    expect(formatFileSize(1.2 * 1024 * MIB)).toBe('1.2 GB');
  });
});

describe('imageTypesText and acceptFor', () => {
  it('names the image types the settings allow', () => {
    expect(imageTypesText(LIMITS.imageMimeTypes)).toBe('PNG, JPEG or WebP');
    expect(imageTypesText(['image/png', 'image/webp'])).toBe('PNG or WebP');
    expect(imageTypesText(['image/png'])).toBe('PNG');
  });

  it('accepts a .zip for the game and the allowed image types for the images', () => {
    expect(acceptFor('GAME_ZIP', LIMITS)).toBe('.zip,application/zip');
    expect(acceptFor('ICON', LIMITS)).toBe('image/png,image/jpeg,image/webp');
  });
});

describe('rulesText', () => {
  it('states each role’s limits from the settings', () => {
    expect(rulesText('GAME_ZIP', LIMITS)).toBe(
      'A .zip file of the game’s web build, up to 500 MB.',
    );
    expect(rulesText('ICON', LIMITS)).toBe(
      'A square PNG, JPEG or WebP image, up to 5 MB. 512 × 512 pixels or larger looks best.',
    );
    expect(rulesText('SCREENSHOT', { ...LIMITS, maxScreenshots: 4 })).toBe(
      'Up to 4 PNG, JPEG or WebP images, each up to 5 MB.',
    );
  });
});

describe('fileRefusal', () => {
  it('lets a .zip within the limit through, whatever type the browser guessed', () => {
    expect(fileRefusal({ name: 'Game.ZIP', size: 10 * MIB, type: '' }, 'GAME_ZIP', LIMITS)).toBe(
      null,
    );
  });

  it('refuses an empty file, a file that is not a .zip, and a ZIP over the limit', () => {
    expect(fileRefusal({ name: 'a.zip', size: 0, type: '' }, 'GAME_ZIP', LIMITS)).toBe(
      '“a.zip” is empty. Choose another file.',
    );
    expect(fileRefusal({ name: 'game.rar', size: 10, type: '' }, 'GAME_ZIP', LIMITS)).toBe(
      '“game.rar” is not a .zip file. Put the game’s web build in a .zip file.',
    );
    expect(fileRefusal({ name: 'big.zip', size: 501 * MIB, type: '' }, 'GAME_ZIP', LIMITS)).toBe(
      '“big.zip” is 501 MB. The largest game ZIP we accept is 500 MB.',
    );
  });

  it('refuses an image of another type or over the limit', () => {
    expect(fileRefusal({ name: 'icon.gif', size: 10, type: 'image/gif' }, 'ICON', LIMITS)).toBe(
      '“icon.gif” is not a PNG, JPEG or WebP image.',
    );
    expect(
      fileRefusal({ name: 'shot.png', size: 6 * MIB, type: 'image/png' }, 'SCREENSHOT', LIMITS),
    ).toBe('“shot.png” is 6 MB. Images can be up to 5 MB.');
    expect(fileRefusal({ name: 'icon.webp', size: MIB, type: 'image/webp' }, 'ICON', LIMITS)).toBe(
      null,
    );
  });

  it('follows changed settings without a code change', () => {
    const tighter: FileLimits = { ...LIMITS, maxZipBytes: MIB, imageMimeTypes: ['image/png'] };
    expect(fileRefusal({ name: 'g.zip', size: 2 * MIB, type: '' }, 'GAME_ZIP', tighter)).toBe(
      '“g.zip” is 2 MB. The largest game ZIP we accept is 1 MB.',
    );
    expect(fileRefusal({ name: 'i.jpg', size: 10, type: 'image/jpeg' }, 'ICON', tighter)).toBe(
      '“i.jpg” is not a PNG image.',
    );
  });
});

describe('screenshotCountRefusal', () => {
  it('allows screenshots up to the limit and says how many more fit', () => {
    expect(screenshotCountRefusal(6, 2, LIMITS)).toBe(null);
    expect(screenshotCountRefusal(7, 2, LIMITS)).toBe('You can add 1 more screenshot (at most 8).');
    expect(screenshotCountRefusal(2, 9, LIMITS)).toBe(
      'You can add 6 more screenshots (at most 8).',
    );
    expect(screenshotCountRefusal(8, 1, LIMITS)).toBe(
      'You already have 8 screenshots, the most we accept. Remove one to add another.',
    );
  });
});
