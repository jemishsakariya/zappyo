'use client';

import { cn } from '@zappyo/ui';
import Image from 'next/image';
import type { JSX } from 'react';

import { mediaImageLoader } from '@/features/catalog';

export type PostImageProps = {
  url: string | null;
  /** The image's own text from the media library; empty when the image only decorates. */
  alt: string;
  sizes: string;
  /** Only for the image that is the page's largest paint (the post's featured image). */
  priority?: boolean;
  className?: string;
};

/**
 * A post's featured image in a 16:9 box filled with `bg-surf2`, so the box keeps its size before the image
 * arrives and when there is none. Media variants are picked by the loader (decision FE-0023), which only a
 * client component can pass to `next/image`.
 */
export function PostImage({
  url,
  alt,
  sizes,
  priority = false,
  className,
}: PostImageProps): JSX.Element {
  return (
    <div className={cn('relative aspect-video overflow-hidden bg-surf2', className)}>
      {url === null ? null : (
        <Image
          src={url}
          alt={alt}
          fill
          sizes={sizes}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          loader={mediaImageLoader}
          className="object-cover"
        />
      )}
    </div>
  );
}
