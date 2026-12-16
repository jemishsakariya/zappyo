import { describe, expect, it } from 'vitest';

import { UNSUPPORTED_REASONS } from '../checks/checks.js';
import { LOAD_WARNINGS } from '../types.js';
import {
  ADVERT_COPY,
  deviceLine,
  errorCopy,
  loadingLabel,
  rotateCopy,
  unsupportedCopy,
  WARNING_COPY,
} from './player-copy.js';

const EVERY_DEVICE = {
  supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
  requiresKeyboard: false,
} as const;

describe('deviceLine', () => {
  it.each([
    [['DESKTOP', 'TABLET', 'PHONE'], 'Desktop, tablet and phone'],
    [['PHONE', 'DESKTOP'], 'Desktop and phone'],
    [['TABLET', 'PHONE'], 'Tablet and phone'],
    [['DESKTOP'], 'Desktop only'],
    [['PHONE'], 'Phone only'],
    [[], 'Not available on any device'],
  ] as const)('lists %j as "%s"', (supportedDevices, line) => {
    expect(deviceLine({ supportedDevices, requiresKeyboard: false })).toBe(line);
  });

  it('says a game that needs a keyboard is desktop only', () => {
    expect(deviceLine({ ...EVERY_DEVICE, requiresKeyboard: true })).toBe(
      'Desktop only · keyboard required',
    );
  });
});

describe('unsupportedCopy', () => {
  it('words every reason a check can give', () => {
    for (const reason of UNSUPPORTED_REASONS) {
      const copy = unsupportedCopy(reason, EVERY_DEVICE);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.help.length).toBeGreaterThan(0);
    }
  });

  it('uses the words of game-player.md', () => {
    expect(unsupportedCopy('needs-keyboard', EVERY_DEVICE).title).toBe(
      'This game needs a keyboard, so it is desktop only.',
    );
    expect(unsupportedCopy('no-webgl', EVERY_DEVICE).title).toBe(
      'Your browser does not support WebGL.',
    );
    expect(unsupportedCopy('no-webgl2', EVERY_DEVICE).title).toBe(
      'Your browser does not support WebGL 2.',
    );
    expect(unsupportedCopy('no-webassembly', EVERY_DEVICE).title).toBe(
      'Your browser does not support WebAssembly.',
    );
    expect(unsupportedCopy('offline', EVERY_DEVICE).title).toBe('Check your connection');
  });

  it('says where a game for other devices plays', () => {
    expect(
      unsupportedCopy('device-not-supported', {
        supportedDevices: ['DESKTOP'],
        requiresKeyboard: false,
      }),
    ).toEqual({ title: 'This game does not run on this device.', help: 'Plays on: Desktop only.' });
  });
});

describe('the other screens', () => {
  it('words every warning', () => {
    for (const warning of LOAD_WARNINGS) {
      expect(WARNING_COPY[warning].length).toBeGreaterThan(0);
    }
    expect(WARNING_COPY['large-build-on-phone']).toBe(
      'This game is large and may not run well on a phone',
    );
  });

  it('asks for a report once no retry is left', () => {
    expect(errorCopy(1).help).toBe('Something went wrong. Try again in a moment.');
    expect(errorCopy(0).help).toBe(
      'It still does not work. Please report the problem so we can look at it.',
    );
    expect(errorCopy(0).title).toBe('The game could not be loaded.');
  });

  it('names the orientation to turn to', () => {
    expect(rotateCopy('LANDSCAPE')).toEqual({
      title: 'Rotate your device',
      help: 'This game plays in landscape.',
    });
    expect(rotateCopy('PORTRAIT').help).toBe('This game plays in portrait.');
  });

  it('shows the progress number only when the game reports one', () => {
    expect(loadingLabel('Car Racing', null)).toBe('Loading Car Racing…');
    expect(loadingLabel('Car Racing', 41.6)).toBe('Loading Car Racing… 42%');
    expect(loadingLabel('Car Racing', 0)).toBe('Loading Car Racing… 0%');
  });
});

describe('ADVERT_COPY', () => {
  it('says the game starts after the ad', () => {
    expect(ADVERT_COPY).toEqual({
      title: 'Advertisement',
      help: 'Your game starts after this short ad.',
    });
  });
});
