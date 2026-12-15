import Image from 'next/image';
import Link from 'next/link';
import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

import { routes } from '@/lib/routes';

import type { SiteBrand } from '../lib/load-brand';

/** Trimmed copies of the owner's files (kyp/reference/brand), used until admins upload their own. */
const DEFAULT_LOGO = '/brand/zappyo-logo.webp';
const DEFAULT_ICON = '/brand/zappyo-icon.webp';

type LogoProps = {
  readonly brand: SiteBrand;
  /** `header` swaps to the square icon below 640px; `footer` always shows the full logo, smaller. */
  readonly placement: 'header' | 'footer';
};

/**
 * The logo, linking home. The image comes from the settings (any size, so it is fitted into a fixed box)
 * and its text alternative is the site name. Uploaded files are already sized by the media pipeline, so
 * they skip the Next.js image optimizer.
 */
export function Logo({ brand, placement }: LogoProps): JSX.Element {
  const logoUrl = brand.logoUrl ?? DEFAULT_LOGO;
  const iconUrl = brand.iconUrl ?? DEFAULT_ICON;

  return (
    <Link
      href={routes.home()}
      className="relative flex shrink-0 touch-target items-center rounded-sm no-underline"
    >
      <span
        className={cn(
          'relative',
          placement === 'header' ? 'hidden h-11 w-24.75 tablet:block' : 'block h-9 w-20.25',
        )}
      >
        <Image
          src={logoUrl}
          alt={brand.siteName}
          fill
          sizes={placement === 'header' ? '99px' : '81px'}
          loading="eager"
          unoptimized={brand.logoUrl !== null}
          className="object-contain object-left"
        />
      </span>
      {placement === 'header' ? (
        <span className="relative block size-8.5 tablet:hidden">
          <Image
            src={iconUrl}
            alt={brand.siteName}
            fill
            sizes="34px"
            loading="eager"
            unoptimized={brand.iconUrl !== null}
            className="object-contain"
          />
        </span>
      ) : null}
    </Link>
  );
}
