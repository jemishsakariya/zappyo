import type { FrameHosting, HostedPlayableGame } from '@zappyo/game-adapters';
import {
  commonGamePlay,
  DEFAULT_RUNTIME_CONFIG,
  GAME_KEY_PATTERN,
  IdSchema,
  SUPPORTED_DEVICES,
  type AdminSubmission,
} from '@zappyo/validation';

import { gameZipOf } from './submission-review';

/*
 * A submission's private preview (P6-AD-03, decision 0028 sections 5 and 9): the player's game for the
 * submitted build, played exactly as the shared player plays a game build's preview (P2-AD-19), with the
 * runtime configuration the scan wrote (ads off).
 *
 * The admin API does not list a submission's preview key or preview build id: the preview address it
 * gives (`{protocol}://preview-{previewKey}.{GAME_DOMAIN}/{token}/{previewBuildId}/{entryPoint}`) carries
 * them. They are read from that address, which must be on the game domain the panel is configured with;
 * the player then checks the whole address again (`buildPreviewUrl`): protocol, host, token, build and the
 * entry point the scan found.
 */

/** The preview host and build an address names, or `null` for an address that is not a preview's. */
export function previewTargetOf(
  previewUrl: string,
  hosting: Pick<FrameHosting, 'gameDomain' | 'protocol'>,
): { previewKey: string; buildId: string } | null {
  let url: URL;
  try {
    url = new URL(previewUrl);
  } catch {
    return null;
  }
  const suffix = `.${hosting.gameDomain}`;
  if (
    url.protocol !== `${hosting.protocol}:` ||
    !url.host.startsWith('preview-') ||
    !url.host.endsWith(suffix)
  ) {
    return null;
  }
  const previewKey = url.host.slice('preview-'.length, url.host.length - suffix.length);
  const [, , buildId = ''] = url.pathname.split('/');
  if (!GAME_KEY_PATTERN.test(previewKey) || !IdSchema.safeParse(buildId).success) {
    return null;
  }
  return { previewKey, buildId };
}

/**
 * The player's game for a submission's preview, or `null` when it has none (no clean ZIP with a ready
 * preview, or an address that is not a preview's). The preview plays on every device, so a reviewer can
 * try a phone game at the phone width on a desktop.
 */
export function toSubmissionPreviewGame(
  submission: Pick<AdminSubmission, 'gameTitle' | 'files' | 'isPreviewAvailable'>,
  previewUrl: string,
  hosting: Pick<FrameHosting, 'gameDomain' | 'protocol'>,
  iconUrl: string | null,
): HostedPlayableGame | null {
  const zip = gameZipOf(submission);
  const target = previewTargetOf(previewUrl, hosting);
  if (
    !submission.isPreviewAvailable ||
    zip?.previewStatus !== 'READY' ||
    zip.previewEntryPoint === null ||
    target === null
  ) {
    return null;
  }
  const runtime = zip.previewRuntimeConfig ?? DEFAULT_RUNTIME_CONFIG;
  return {
    ...commonGamePlay({
      gameKey: target.previewKey,
      gameType: zip.previewEngine,
      integrationMethod: 'ZIP_UPLOAD',
      supportedDevices: SUPPORTED_DEVICES,
      runtime,
    }),
    integrationMethod: 'ZIP_UPLOAD',
    buildId: target.buildId,
    entryPoint: zip.previewEntryPoint,
    runtimeParameters: runtime.runtimeParameters,
    title: submission.gameTitle,
    iconUrl,
    artworkUrl: null,
  };
}
