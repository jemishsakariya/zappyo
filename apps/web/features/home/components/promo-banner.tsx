import { Button, cn, hueStyle } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX } from 'react';

export type PromoBannerProps = {
  headline: string;
  text: string;
  /** A path on the site or an https address (the API checks it). */
  linkUrl: string;
  linkLabel: string;
  colorHue: number | null;
  /** The `id` of the headline, so the section is named by it. */
  headingId: string;
};

/**
 * An admin's promotional banner on the homepage, in the shape of the list banner (ui-ux-design-system.md
 * 7.5): the tint, a tilted swatch, the headline, a line of text and one link. A link to another site opens
 * there with `noopener`.
 */
export function PromoBanner({
  headline,
  text,
  linkUrl,
  linkLabel,
  colorHue,
  headingId,
}: PromoBannerProps): JSX.Element {
  const isOwnPage = linkUrl.startsWith('/');
  return (
    <div
      style={colorHue === null ? undefined : hueStyle(colorHue)}
      className={cn(
        'relative flex flex-col items-start gap-3 overflow-hidden rounded-3xl p-7',
        colorHue === null ? 'bg-surf' : 'bg-tint',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute -top-10 -right-7.5 size-45 rotate-18 rounded-[44px] opacity-90',
          colorHue === null ? 'bg-surf2' : 'bg-swatch',
        )}
      />
      <h2 id={headingId} className="relative text-title-section">
        {headline}
      </h2>
      {text === '' ? null : <p className="relative max-w-160 text-body text-ink/80">{text}</p>}
      <Button asChild variant="accent" size="lg" className="relative">
        {isOwnPage ? (
          <Link href={linkUrl}>{linkLabel}</Link>
        ) : (
          <a href={linkUrl} rel="noopener noreferrer">
            {linkLabel}
          </a>
        )}
      </Button>
    </div>
  );
}
