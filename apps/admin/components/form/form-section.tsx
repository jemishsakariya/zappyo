import { useId, type JSX, type ReactNode } from 'react';

import { cn } from '@zappyo/ui';

type FormSectionProps = {
  title: string;
  /** One line saying what the section is for (kyp/adminpanel/ui-ux.md section 5). */
  description?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
};

/** One card of a form: a title, a line of help, then its fields. */
export function FormSection({
  title,
  description,
  children,
  className,
}: FormSectionProps): JSX.Element {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex flex-col gap-4 rounded-lg border border-line bg-surf p-5', className)}
    >
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-title-small">
          {title}
        </h2>
        {description === undefined ? null : <p className="text-body-sm text-mute">{description}</p>}
      </div>
      {children}
    </section>
  );
}
