import type { JSX, ReactNode } from 'react';

/** One titled block of a gallery page. */
export function GallerySection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="flex flex-col gap-3.5 border-t border-line pt-6">
      <h2 className="text-title-section">{title}</h2>
      {children}
    </section>
  );
}
