import {
  MAX_SCREENSHOTS_PER_GAME,
  type AdminGame,
  type GameMediaRole,
  type MediaAssetSummary,
  type MediaKind,
  type PutGameMediaBody,
} from '@zappyo/validation';

import { pixelsText, type MinImageSize } from '@/components/pickers/image-size';

/*
 * The game's images on the Media tab (kyp/adminpanel/game-management-flow.md, "Game images"): what each one
 * is for, the file type it takes, and the advised size, from where the website shows it. The sizes are
 * advice: a smaller image gets a warning, and the API takes it.
 */

/** The roles the Media tab edits, each one image. Screenshots are a list of their own. */
export const SINGLE_IMAGE_ROLES = [
  'ICON',
  'THUMBNAIL',
  'FEATURED',
  'BANNER',
  'PREVIEW_VIDEO',
] as const;
export type SingleImageRole = (typeof SINGLE_IMAGE_ROLES)[number];

export type ImageRule = {
  label: string;
  /** Where the website shows it, and whether publishing needs it. */
  use: string;
  /** "A square image", "4:3". */
  shape: string;
  kind: MediaKind;
  minSize: MinImageSize;
};

export const IMAGE_RULES: Readonly<Record<SingleImageRole | 'SCREENSHOT', ImageRule>> = {
  ICON: {
    label: 'Icon',
    use: "Shown beside the game's name and on its player. Needed to publish.",
    shape: 'A square image',
    kind: 'IMAGE',
    minSize: { width: 512, height: 512 },
  },
  THUMBNAIL: {
    label: 'Thumbnail',
    use: 'Shown on game cards and behind the Play button. Needed to publish.',
    shape: 'A 4:3 image',
    kind: 'IMAGE',
    minSize: { width: 800, height: 600 },
  },
  FEATURED: {
    label: 'Featured image',
    use: 'Shown large when the home page features the game.',
    shape: 'A 16:9 image',
    kind: 'IMAGE',
    minSize: { width: 1280, height: 720 },
  },
  BANNER: {
    label: 'Banner',
    use: 'A wide image for the top of the game page.',
    shape: 'A 3:1 image',
    kind: 'IMAGE',
    minSize: { width: 1920, height: 640 },
  },
  PREVIEW_VIDEO: {
    label: 'Preview',
    use: "Plays when a visitor points at the game's card. Only GIFs for now.",
    shape: 'An animated GIF in the 4:3 shape of the thumbnail',
    kind: 'GIF',
    minSize: { width: 400, height: 300 },
  },
  SCREENSHOT: {
    label: 'Screenshots',
    use: `Shown in this order on the game page. Up to ${String(MAX_SCREENSHOTS_PER_GAME)}.`,
    shape: 'Landscape or portrait, as the game plays',
    kind: 'IMAGE',
    minSize: { width: 1280, height: 720, eitherWay: true },
  },
};

/** "A square image, at least 512 × 512 pixels. Shown beside…" */
export function imageHint(rule: ImageRule): string {
  return `${rule.shape}, at least ${pixelsText(rule.minSize.width, rule.minSize.height)}. ${rule.use}`;
}

/** The Media tab's values: one file (or none) per single role, and the screenshots in order. */
export type GameMediaValues = Record<SingleImageRole, MediaAssetSummary | null> & {
  screenshots: MediaAssetSummary[];
};

/** The form's values for a game as the API gives it. */
export function mediaValuesOf(game: AdminGame): GameMediaValues {
  const single = (role: SingleImageRole): MediaAssetSummary | null =>
    game.media.find((item) => item.role === role)?.asset ?? null;
  return {
    ICON: single('ICON'),
    THUMBNAIL: single('THUMBNAIL'),
    FEATURED: single('FEATURED'),
    BANNER: single('BANNER'),
    PREVIEW_VIDEO: single('PREVIEW_VIDEO'),
    screenshots: game.media
      .filter((item) => item.role === 'SCREENSHOT')
      .toSorted((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => item.asset),
  };
}

const EDITED_ROLES: ReadonlySet<GameMediaRole> = new Set<GameMediaRole>([
  ...SINGLE_IMAGE_ROLES,
  'SCREENSHOT',
]);

/**
 * The save body. The API replaces every role at once, so the roles this tab does not edit (the social
 * image, set on the SEO tab) go back as the game has them.
 */
export function mediaBody(
  values: GameMediaValues,
  game: AdminGame,
  updatedAt: string,
): PutGameMediaBody {
  const singles = SINGLE_IMAGE_ROLES.flatMap((role) => {
    const asset = values[role];
    return asset === null ? [] : [{ role, mediaAssetId: asset.id }];
  });
  const screenshots = values.screenshots.map((asset) => ({
    role: 'SCREENSHOT' as const,
    mediaAssetId: asset.id,
  }));
  const kept = game.media
    .filter((item) => !EDITED_ROLES.has(item.role))
    .map((item) => ({ role: item.role, mediaAssetId: item.asset.id }));
  return { items: [...singles, ...screenshots, ...kept], updatedAt };
}
