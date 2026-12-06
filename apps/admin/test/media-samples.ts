import type { AdminMediaAsset, AdminMediaAssetDetail } from '@zappyo/validation';

/** Sample media files for the media tests. */

export function sampleMedia(overrides: Partial<AdminMediaAsset> = {}): AdminMediaAsset {
  const id = overrides.id ?? 'media-1';
  return {
    id,
    kind: 'IMAGE',
    status: 'READY',
    url: `https://assets.example.test/media/${id}/1280.webp`,
    width: 1280,
    height: 720,
    altText: 'A red rocket',
    originalFileName: 'rocket.png',
    mimeType: 'image/png',
    sizeBytes: 300 * 1024,
    title: 'Rocket',
    variants: [
      {
        format: 'webp',
        width: 1280,
        height: 720,
        sizeBytes: 90_000,
        url: `https://assets.example.test/media/${id}/1280.webp`,
      },
      {
        format: 'webp',
        width: 320,
        height: 180,
        sizeBytes: 9_000,
        url: `https://assets.example.test/media/${id}/320.webp`,
      },
      {
        format: 'avif',
        width: 320,
        height: 180,
        sizeBytes: 7_000,
        url: `https://assets.example.test/media/${id}/320.avif`,
      },
    ],
    createdAt: '2026-12-06T10:00:00.000Z',
    updatedAt: '2026-12-06T10:05:00.000Z',
    ...overrides,
  };
}

export function sampleMediaDetail(
  overrides: Partial<AdminMediaAssetDetail> = {},
): AdminMediaAssetDetail {
  return { ...sampleMedia(overrides), usage: [], ...overrides };
}
