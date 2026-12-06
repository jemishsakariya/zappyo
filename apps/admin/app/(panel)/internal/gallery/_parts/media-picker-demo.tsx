'use client';

import type { MediaAssetSummary } from '@zappyo/validation';
import { useState, type JSX } from 'react';

import { MediaField } from '@/components/pickers/media-picker';

/*
 * The media field and picker (P2-AD-03). Like the upload demo it is real: it lists the media library
 * through the API, so it shows the files uploaded there (or with the demo above).
 */
export function MediaPickerDemo(): JSX.Element {
  const [value, setValue] = useState<MediaAssetSummary | null>(null);
  return (
    <div id="media-picker-demo" className="flex max-w-xl flex-col gap-3">
      <MediaField
        label="Sample banner"
        hint="A wide image, at least 1200 × 400 px."
        kind="IMAGE"
        value={value}
        onChange={setValue}
      />
      <p className="text-meta text-mute" data-testid="media-picker-value">
        {value === null ? 'No image chosen.' : `Chosen: ${value.id}.`}
      </p>
    </div>
  );
}
