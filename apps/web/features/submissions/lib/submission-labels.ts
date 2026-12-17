import type {
  GameType,
  SubmissionFileRole,
  SubmissionStatus,
  SupportedDevice,
} from '@zappyo/validation';

/*
 * The words the developer pages use for the submission enums. Records, so TypeScript refuses a missing
 * value when an enum grows.
 */

/** How a developer knows each game type (the technologies `/submit-game` lists and the form offers). */
export const GAME_TYPE_NAMES: Readonly<Record<GameType, string>> = {
  HTML5: 'HTML5 (HTML, CSS and JavaScript)',
  PHASER: 'Phaser',
  CONSTRUCT: 'Construct',
  GODOT: 'Godot (web export)',
  UNITY_WEBGL: 'Unity (WebGL build)',
  PLAYCANVAS: 'PlayCanvas',
  THREEJS: 'Three.js',
  EXTERNAL_IFRAME: 'A game on your own website (we show it in a frame)',
  CUSTOM: 'Another engine with a custom set-up',
};

/**
 * The technologies no real build of has been played on Zappyo yet (P8-FE-06, decision 0031 section 4;
 * kyp/frontend/game-player.md section 14). `/submit-game` says so next to their names.
 */
export const NOT_YET_VERIFIED: Readonly<Partial<Record<GameType, string>>> = {
  CONSTRUCT: 'not yet verified with a real build',
  UNITY_WEBGL: 'Brotli, Gzip or uncompressed; the decompression fallback is not yet verified',
};

/** A technology as `/submit-game` lists it: its name, and what is not yet verified about it. */
export function technologyText(type: GameType): string {
  const note = NOT_YET_VERIFIED[type];
  return note === undefined ? GAME_TYPE_NAMES[type] : `${GAME_TYPE_NAMES[type]} (${note})`;
}

export const DEVICE_NAMES: Readonly<Record<SupportedDevice, string>> = {
  DESKTOP: 'Desktop',
  TABLET: 'Tablet',
  PHONE: 'Phone',
};

export const FILE_ROLE_NAMES: Readonly<Record<SubmissionFileRole, string>> = {
  GAME_ZIP: 'Game ZIP file',
  ICON: 'Icon',
  SCREENSHOT: 'Screenshot',
};

/** A status as the developer sees it: a short name and what it means for them. */
export type StatusText = { name: string; explanation: string };

export const SUBMISSION_STATUS_TEXTS: Readonly<Record<SubmissionStatus, StatusText>> = {
  PENDING_EMAIL_VERIFICATION: {
    name: 'Waiting for your email',
    explanation: 'Confirm your email address with the link we sent you. It works for 24 hours.',
  },
  AWAITING_FILES: {
    name: 'Waiting for your files',
    explanation: 'Your email is confirmed. Your game goes to review once its files are uploaded.',
  },
  SCANNING: {
    name: 'Checking your files',
    explanation:
      'We are checking your files for safety. Your game joins the review queue straight after.',
  },
  PENDING_REVIEW: {
    name: 'In the review queue',
    explanation: 'Our team will play your game and get back to you by email.',
  },
  CHANGES_REQUESTED: {
    name: 'Changes requested',
    explanation: 'Our team asked for changes. Read the message below, then send new files.',
  },
  APPROVED: {
    name: 'Approved',
    explanation: 'Your game was accepted. We are preparing it for the site.',
  },
  REJECTED: {
    name: 'Not accepted',
    explanation: 'We cannot publish this game. The reason is below.',
  },
  EXPIRED: {
    name: 'Expired',
    explanation:
      'This submission was not finished in time and its files were deleted. You are welcome to submit the game again.',
  },
  CONVERTED_TO_DRAFT: {
    name: 'Approved',
    explanation: 'Your game was accepted and is being prepared for the site.',
  },
};
