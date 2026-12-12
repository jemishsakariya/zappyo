import type {
  AdminCategory,
  BulkGameResult,
  ExternalCheckStatus,
  GameType,
  IntegrationMethod,
  PublishRequirementKey,
  SupportedDevice,
} from '@zappyo/validation';

/*
 * The words the games screens show for API values (kyp/adminpanel/ui-ux.md section 6: sentence case).
 * A `Record` over each type makes TypeScript refuse a missing value.
 */

export const GAME_TYPE_LABELS: Record<GameType, string> = {
  UNITY_WEBGL: 'Unity WebGL',
  HTML5: 'HTML5',
  PHASER: 'Phaser',
  GODOT: 'Godot',
  CONSTRUCT: 'Construct',
  PLAYCANVAS: 'PlayCanvas',
  THREEJS: 'Three.js',
  EXTERNAL_IFRAME: 'External URL',
  CUSTOM: 'Custom',
};

/** How the game was added, as the create form names it. */
export const INTEGRATION_METHOD_LABELS: Record<IntegrationMethod, string> = {
  ZIP_UPLOAD: 'ZIP upload',
  FOLDER_UPLOAD: 'Folder upload',
  EXTERNAL_URL: 'External URL',
  CUSTOM: 'Custom configuration',
};

export const SUPPORTED_DEVICE_LABELS: Record<SupportedDevice, string> = {
  DESKTOP: 'Desktop',
  TABLET: 'Tablet',
  PHONE: 'Phone',
};

/** The result of the external URL check (kyp/backend/game-pipeline.md section 12). */
export const EXTERNAL_CHECK_LABELS: Record<ExternalCheckStatus, string> = {
  VALID: 'Passed',
  INVALID: 'Refused',
  UNREACHABLE: 'Could not be reached',
};

/** What each publish requirement asks for, as a short noun phrase: "Missing: icon, thumbnail". */
export const PUBLISH_REQUIREMENT_LABELS: Record<PublishRequirementKey, string> = {
  title: 'title',
  slug: 'slug',
  shortDescription: 'short description',
  longDescription: 'long description',
  primaryCategory: 'primary category',
  licenseInfo: 'licensing information',
  licenseConfirmed: 'distribution rights confirmation',
  icon: 'icon',
  thumbnail: 'thumbnail',
  activeBuild: 'active build',
  supportedDevices: 'supported devices',
  orientation: 'orientation',
};

/** "1 play", "1,204 plays". */
export function playsText(count: number): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? 'play' : 'plays'}`;
}

/** "1 game", "12 games". */
export function gamesText(count: number): string {
  return `${count} ${count === 1 ? 'game' : 'games'}`;
}

/**
 * The category filter's choices: every category by its path ("Action / Shooter"), in tree order. The tree
 * comes in tree order with each parent before its subcategories.
 */
export function categoryFilterOptions(
  tree: readonly AdminCategory[],
): Array<{ value: string; label: string }> {
  const paths = new Map<string, string>();
  return tree.map((category) => {
    const parent = category.parentId === null ? undefined : paths.get(category.parentId);
    const path = parent === undefined ? category.name : `${parent} / ${category.name}`;
    paths.set(category.id, path);
    return { value: category.id, label: path };
  });
}

/** Why one game of a bulk action was refused, with what is missing when it is not ready to publish. */
export function bulkFailureText(result: BulkGameResult): string {
  const error = result.error;
  if (error === null) {
    return '';
  }
  if (error.code === 'GAME_NOT_READY') {
    const missing = missingOf(error.details);
    if (missing.length > 0) {
      return `${error.message} Missing: ${missing.map((key) => PUBLISH_REQUIREMENT_LABELS[key]).join(', ')}.`;
    }
  }
  return error.message;
}

function missingOf(details: unknown): PublishRequirementKey[] {
  if (typeof details !== 'object' || details === null || !('missing' in details)) {
    return [];
  }
  const { missing } = details;
  if (!Array.isArray(missing)) {
    return [];
  }
  return missing.filter((key): key is PublishRequirementKey =>
    Object.hasOwn(PUBLISH_REQUIREMENT_LABELS, String(key)),
  );
}
