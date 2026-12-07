import type { JSX, ReactNode, Ref } from 'react';

type PageHeaderProps = {
  /** The page's one `h1`. */
  title: string;
  /** One optional line of help under the title. */
  description?: string;
  /** At most one primary action, on the right; secondary actions are soft buttons or a "More" menu. */
  actions?: ReactNode;
  /** For an item being edited: its status badge, next to the title. */
  status?: ReactNode;
  /**
   * Makes the title focusable from code: where focus goes when the item it was on is gone (a deleted row
   * of the page's list).
   */
  headingRef?: Ref<HTMLHeadingElement>;
};

/** The top of every panel page (kyp/adminpanel/ui-ux.md section 2). */
export function PageHeader({
  title,
  description,
  actions,
  status,
  headingRef,
}: PageHeaderProps): JSX.Element {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1
            ref={headingRef}
            tabIndex={headingRef === undefined ? undefined : -1}
            className="text-title-section focus:outline-none"
          >
            {title}
          </h1>
          {status}
        </div>
        {description === undefined ? null : <p className="text-body-sm text-mute">{description}</p>}
      </div>
      {actions === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
