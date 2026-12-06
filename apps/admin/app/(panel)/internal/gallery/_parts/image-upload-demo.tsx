'use client';

import { useState, type JSX } from 'react';

import { ImageUpload, type ImageUploadValue } from '@/components/upload';

/*
 * The image upload widget (P2-AD-02). Unlike the other demos this one is real: the file goes through the
 * API to storage and the worker processes it, so it needs `media.manage` and the worker running. The new
 * file lands in the media library, unused.
 */
export function ImageUploadDemo(): JSX.Element {
  const [value, setValue] = useState<ImageUploadValue | null>(null);
  return (
    <div id="image-upload-demo" className="flex max-w-xl flex-col gap-3">
      <ImageUpload
        label="Sample icon"
        minSize={{ width: 64, height: 64 }}
        shapeHint="Square"
        altTextRequired
        value={value}
        onChange={setValue}
      />
      <p className="text-meta text-mute" data-testid="image-upload-value">
        {value === null
          ? 'No image chosen.'
          : `Chosen: ${value.mediaAssetId}, alt text “${value.altText}”.`}
      </p>
    </div>
  );
}
