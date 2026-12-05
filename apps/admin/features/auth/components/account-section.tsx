import { useId, type JSX, type ReactNode } from 'react';

type AccountSectionProps = {
  title: string;
  /** Beside the title: a status badge, for example. */
  aside?: ReactNode;
  /** At the right of the heading row: the section's main button. */
  action?: ReactNode;
  /** One line under the heading. */
  description?: string;
  children: ReactNode;
};

/** One card of My account, named by its heading for screen readers. */
export function AccountSection({
  title,
  aside,
  action,
  description,
  children,
}: AccountSectionProps): JSX.Element {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex max-w-160 flex-col gap-4 rounded-lg border border-line bg-surf p-5"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={titleId} className="text-title-small">
          {title}
        </h2>
        {aside}
        {action === undefined ? null : <div className="ml-auto">{action}</div>}
      </div>
      {description === undefined ? null : <p className="text-body-sm text-mute">{description}</p>}
      {children}
    </section>
  );
}
