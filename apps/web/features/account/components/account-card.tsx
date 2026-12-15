import type { JSX, ReactNode } from 'react';

export type AccountCardProps = {
  title: string;
  /** One line under the title. */
  intro?: string;
  children: ReactNode;
};

/** The frame of every account page: a centred card with the page's `h1`. */
export function AccountCard({ title, intro, children }: AccountCardProps): JSX.Element {
  return (
    <section className="mx-auto flex w-full max-w-110 flex-col gap-6 rounded-3xl bg-surf p-6 tablet:p-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-title-section">{title}</h1>
        {intro === undefined ? null : <p className="text-body text-mute">{intro}</p>}
      </div>
      {children}
    </section>
  );
}
