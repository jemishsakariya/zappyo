import type { JSX, ReactNode } from 'react';

export type DeveloperLinkCardProps = {
  title: string;
  children: ReactNode;
};

/** The frame of the pages a developer opens from our emails: a centred card with the page's `h1`. */
export function DeveloperLinkCard({ title, children }: DeveloperLinkCardProps): JSX.Element {
  return (
    <section className="mx-auto flex w-full max-w-180 flex-col gap-6 rounded-3xl bg-surf p-6 tablet:p-8">
      <h1 className="text-title-section">{title}</h1>
      {children}
    </section>
  );
}
