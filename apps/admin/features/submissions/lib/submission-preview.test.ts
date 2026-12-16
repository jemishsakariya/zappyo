import { describe, expect, it } from 'vitest';

import {
  SAMPLE_PREVIEW_BUILD_ID,
  SAMPLE_PREVIEW_KEY,
  sampleSubmission,
  sampleSubmissionFile,
  samplePreviewUrl,
} from '@/test/submission-samples';

import { previewTargetOf, toSubmissionPreviewGame } from './submission-preview';

const HOSTING = { gameDomain: 'games.localhost:8080', protocol: 'http' } as const;

describe('submission preview', () => {
  it('reads the preview key and build from a preview address on the game domain', () => {
    expect(previewTargetOf(samplePreviewUrl(), HOSTING)).toEqual({
      previewKey: SAMPLE_PREVIEW_KEY,
      buildId: SAMPLE_PREVIEW_BUILD_ID,
    });
  });

  it('refuses an address on another host, protocol or shape', () => {
    const others = [
      samplePreviewUrl().replace('games.localhost', 'evil.test'),
      samplePreviewUrl().replace('http:', 'https:'),
      samplePreviewUrl().replace('preview-', 'play-'),
      samplePreviewUrl().replace(SAMPLE_PREVIEW_BUILD_ID, 'not-an-id'),
      samplePreviewUrl().replace(SAMPLE_PREVIEW_KEY, 'BAD_KEY'),
      'not a url',
    ];
    for (const address of others) {
      expect(previewTargetOf(address, HOSTING)).toBeNull();
    }
  });

  it('makes the player’s game from the ready ZIP, on every device', () => {
    const game = toSubmissionPreviewGame(sampleSubmission(), samplePreviewUrl(), HOSTING, null);
    expect(game).toMatchObject({
      gameKey: SAMPLE_PREVIEW_KEY,
      buildId: SAMPLE_PREVIEW_BUILD_ID,
      entryPoint: 'index.html',
      integrationMethod: 'ZIP_UPLOAD',
      title: 'Owl Run',
    });
  });

  it('has no game without a ready preview', () => {
    expect(
      toSubmissionPreviewGame(
        sampleSubmission({ isPreviewAvailable: false }),
        samplePreviewUrl(),
        HOSTING,
        null,
      ),
    ).toBeNull();
    expect(
      toSubmissionPreviewGame(
        sampleSubmission({ files: [sampleSubmissionFile({ previewStatus: 'PROCESSING' })] }),
        samplePreviewUrl(),
        HOSTING,
        null,
      ),
    ).toBeNull();
  });
});
