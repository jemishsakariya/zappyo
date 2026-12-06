import { describe, expect, it } from 'vitest';

import { checkContract } from '../../test/contract-checks.js';
import {
  ListMediaQuerySchema,
  MediaVariantRecordsSchema,
  UpdateMediaAssetBodySchema,
} from './media.schemas.js';

describe('media contracts', () => {
  it('update: accepts alt text and title, refuses unknown keys and over-long text', () => {
    checkContract({
      name: 'update',
      schema: UpdateMediaAssetBodySchema,
      valid: { altText: 'A red car', updatedAt: '2026-12-06T10:00:00.000Z' },
      longField: 'altText',
    });
  });

  it('filters the library by kind and status from the lists', () => {
    expect(ListMediaQuerySchema.parse({ kind: 'IMAGE', status: 'READY' })).toMatchObject({
      kind: 'IMAGE',
      status: 'READY',
      sort: '-createdAt',
    });
    expect(ListMediaQuerySchema.safeParse({ kind: 'SVG' }).success).toBe(false);
  });

  it('stores variants as keys and refuses anything else', () => {
    const variant = {
      format: 'webp',
      width: 640,
      height: 360,
      sizeBytes: 1024,
      key: 'media/a/w640.webp',
    };
    expect(MediaVariantRecordsSchema.safeParse([variant]).success).toBe(true);
    expect(MediaVariantRecordsSchema.safeParse([{ ...variant, url: 'https://x' }]).success).toBe(
      false,
    );
    expect(MediaVariantRecordsSchema.safeParse([{ ...variant, format: 'png' }]).success).toBe(
      false,
    );
  });
});
