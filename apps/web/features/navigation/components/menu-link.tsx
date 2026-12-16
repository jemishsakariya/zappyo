import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { menuLinkAttributes, type NavigationLink } from '../lib/navigation';

type MenuLinkProps = {
  readonly link: NavigationLink;
  readonly className: string;
  readonly children: ReactNode;
  readonly title?: string | undefined;
  readonly 'aria-current'?: 'page' | undefined;
  /** Called after the link is followed: the drawer closes. */
  readonly onClick?: (() => void) | undefined;
};

/**
 * A link of an admin-made menu. A path on this site is a `next/link` (client navigation and prefetch); an
 * address on another site is a plain `<a>` with `rel="noopener noreferrer"`. Either opens a new tab only
 * when the admin asked for it.
 */
export function MenuLink({ link, children, onClick, ...props }: MenuLinkProps): JSX.Element {
  const attributes = menuLinkAttributes(link);
  // Only a client component passes a handler: the server-drawn footer must not hand `next/link` a function.
  const clickProps = onClick === undefined ? {} : { onClick };
  if (link.isExternal) {
    return (
      <a href={link.href} {...attributes} {...clickProps} {...props}>
        {children}
      </a>
    );
  }
  return (
    <Link href={link.href} {...attributes} {...clickProps} {...props}>
      {children}
    </Link>
  );
}
