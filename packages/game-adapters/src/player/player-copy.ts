/**
 * What the player says (kyp/frontend/game-player.md sections 3 and 7). The checks, the machine and the
 * adapters give reason codes; the words live here, in one place.
 */
import type { GameRequirements, UnsupportedReason } from '../checks/checks.js';
import type { LoadWarning } from '../types.js';

/** A short title and one line of help, as every stage screen shows. */
export interface StageCopy {
  readonly title: string;
  readonly help: string;
}

const DEVICE_NAMES = [
  ['DESKTOP', 'desktop'],
  ['TABLET', 'tablet'],
  ['PHONE', 'phone'],
] as const;

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The idle screen's device line, from the same data the checks read, so the visitor knows before pressing
 * Play: "Desktop, tablet and phone", "Desktop only · keyboard required". Only a desktop is taken to have a
 * keyboard (section 7), so a game that needs one is desktop only.
 */
export function deviceLine(
  game: Pick<GameRequirements, 'supportedDevices' | 'requiresKeyboard'>,
): string {
  if (game.requiresKeyboard) {
    return 'Desktop only · keyboard required';
  }
  const names = DEVICE_NAMES.filter(([device]) => game.supportedDevices.includes(device)).map(
    ([, name]) => name,
  );
  const last = names.pop();
  if (last === undefined) {
    return 'Not available on any device';
  }
  if (names.length === 0) {
    return `${capitalize(last)} only`;
  }
  return capitalize(`${names.join(', ')} and ${last}`);
}

const NEWER_BROWSER = 'Try an up-to-date Chrome, Edge, Firefox or Safari.';

/** Why the game cannot run here. `offline` also offers Try again (section 7). */
export function unsupportedCopy(
  reason: UnsupportedReason,
  game: Pick<GameRequirements, 'supportedDevices' | 'requiresKeyboard'>,
): StageCopy {
  switch (reason) {
    case 'device-not-supported':
      return {
        title: 'This game does not run on this device.',
        help: `Plays on: ${deviceLine(game)}.`,
      };
    case 'needs-keyboard':
      return {
        title: 'This game needs a keyboard, so it is desktop only.',
        help: 'Open it on a computer to play.',
      };
    case 'no-webgl':
      return { title: 'Your browser does not support WebGL.', help: NEWER_BROWSER };
    case 'no-webgl2':
      return { title: 'Your browser does not support WebGL 2.', help: NEWER_BROWSER };
    case 'no-webassembly':
      return { title: 'Your browser does not support WebAssembly.', help: NEWER_BROWSER };
    case 'offline':
      return {
        title: 'Check your connection',
        help: 'You seem to be offline. Connect to the internet and try again.',
      };
  }
}

/** The warnings an adapter gives, shown on the idle screen. They never stop Play. */
export const WARNING_COPY: { readonly [Warning in LoadWarning]: string } = {
  'large-build-on-phone': 'This game is large and may not run well on a phone',
};

export const TIMEOUT_COPY: StageCopy = {
  title: 'This game is taking too long to load.',
  help: 'Check your connection, then try again.',
};

/** A failed load or a game that stopped. With no retries left, only reporting is offered. */
export function errorCopy(retriesLeft: number): StageCopy {
  return {
    title: 'The game could not be loaded.',
    help:
      retriesLeft > 0
        ? 'Something went wrong. Try again in a moment.'
        : 'It still does not work. Please report the problem so we can look at it.',
  };
}

/** The game's data or the site's configuration is wrong (a `PlayerProblem`): retrying cannot help. */
export const PROBLEM_COPY: StageCopy = {
  title: 'The game could not be loaded.',
  help: 'This game is not set up correctly. Please report the problem.',
};

/** The pre-game ad (`advert`, P5-FE-10): the page draws the ad over this screen. */
export const ADVERT_COPY: StageCopy = {
  title: 'Advertisement',
  help: 'Your game starts after this short ad.',
};

/** The rotate prompt: the checks' `rotate`, or a refused orientation lock in fullscreen (section 8). */
export function rotateCopy(orientation: 'LANDSCAPE' | 'PORTRAIT'): StageCopy {
  return {
    title: 'Rotate your device',
    help: `This game plays in ${orientation === 'LANDSCAPE' ? 'landscape' : 'portrait'}.`,
  };
}

/** "Loading Car Racing… 42%", without the number while the game reports no progress. */
export function loadingLabel(title: string, progress: number | null): string {
  return progress === null ? `Loading ${title}…` : `Loading ${title}… ${Math.round(progress)}%`;
}
