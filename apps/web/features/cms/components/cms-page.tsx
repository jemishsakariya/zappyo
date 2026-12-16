import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { Breadcrumb, type BreadcrumbItem } from '@zappyo/ui';

import { RichText } from '@/components/rich-text';
import { formatDate } from '@/features/catalog';

export type CmsPageProps = {
  title: string;
  /** Cleaned again by `RichText` before it is drawn. */
  contentHtml: string;
  updatedAt: string;
  breadcrumb: readonly BreadcrumbItem[];
  /** Drawn above the breadcrumb: the preview banner. */
  notice?: ReactNode;
};

/**
 * A CMS page (P4-FE-08): the breadcrumb, the title, when it was last updated and its text. The public route
 * and the admin's preview draw the same component, so a preview looks like the page will.
 */
export function CmsPage({
  title,
  contentHtml,
  updatedAt,
  breadcrumb,
  notice,
}: CmsPageProps): JSX.Element {
  return (
    <article className="flex flex-col gap-5 pb-6">
      {notice}
      <Breadcrumb items={breadcrumb} linkComponent={Link} />
      <header className="flex flex-col gap-2">
        <h1 className="text-display-list">{title}</h1>
        <p className="text-meta text-mute">
          Last updated <time dateTime={updatedAt}>{formatDate(updatedAt)}</time>
        </p>
      </header>
      <RichText html={contentHtml} />
    </article>
  );
}

/** The band above a preview, so an admin never mistakes it for the public page. */
export function PreviewBanner({ children }: { children: ReactNode }): JSX.Element {
  return (
    <p className="rounded-lg border border-acc bg-surf2 px-4 py-3 text-body-sm text-ink">
      <span className="label-mono mr-2 text-acc">Preview</span>
      {children}
    </p>
  );
}

/** What a preview link shows when its token was refused: no page, and what to do next. */
export function ExpiredPreview(): JSX.Element {
  return (
    <section className="flex max-w-180 flex-col gap-3 py-6">
      <h1 className="text-display-list">This preview link has expired</h1>
      <p className="text-body-lg text-mute">
        Preview links work for a short time only. Open the page in the admin panel and choose
        Preview again.
      </p>
    </section>
  );
}
