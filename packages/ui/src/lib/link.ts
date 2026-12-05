import type { AnchorHTMLAttributes, ComponentType, CSSProperties, ReactNode } from 'react';

/**
 * The props our navigation pieces give a link, and nothing more, so `next/link` fits as well as a plain
 * `'a'`.
 */
export type LinkProps = {
  href: string;
  children?: ReactNode;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  rel?: string | undefined;
  'aria-current'?: AnchorHTMLAttributes<HTMLAnchorElement>['aria-current'];
  'aria-label'?: string | undefined;
};

/**
 * The component a navigation piece uses to draw its links. packages/ui does not know Next.js, so the
 * website passes `next/link` (client-side navigation, prefetch); the default is a plain `<a>`.
 */
export type LinkComponent = ComponentType<LinkProps> | 'a';
