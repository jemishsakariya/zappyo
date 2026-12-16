'use client';

import type { JSX, ReactNode } from 'react';

import { Dialog, DialogContent } from '@zappyo/ui';

type InboxDrawerProps = {
  /** Whether the drawer shows: an item is named in the URL. */
  open: boolean;
  /** The item's name once loaded ("Message", "Report" before). */
  title: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * The right-hand drawer of the inboxes (kyp/adminpanel/ui-ux.md section 8): the `@zappyo/ui` Dialog at the
 * right edge, full height, so it traps focus, closes on Esc and gives focus back to the row's link.
 */
export function InboxDrawer({ open, title, onClose, children }: InboxDrawerProps): JSX.Element {
  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
    >
      <DialogContent
        title={title}
        className="top-0 right-0 left-auto h-dvh max-h-dvh w-full max-w-xl translate-x-0 translate-y-0 rounded-none"
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** One titled part of a drawer: "Message", "Status and priority", "Internal notes", "History". */
export function DrawerSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): JSX.Element {
  const id = `drawer-section-${title.toLowerCase().replaceAll(/[^a-z]+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line pt-4">
      <h3 id={id} className="text-title-small">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Label and value pairs: who sent a message, when, from which page. */
export function FactList({
  facts,
}: {
  facts: ReadonlyArray<readonly [term: string, detail: ReactNode]>;
}): JSX.Element {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-body-sm">
      {facts.map(([term, detail]) => (
        <div key={term} className="contents">
          <dt className="text-mute">{term}</dt>
          <dd className="min-w-0 break-words text-ink">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Text a visitor wrote: plain text with its line breaks, never HTML. */
export function VisitorText({ text, emptyText }: { text: string; emptyText: string }): JSX.Element {
  if (text.trim() === '') {
    return <p className="text-body-sm text-mute">{emptyText}</p>;
  }
  return (
    <p className="rounded-md bg-surf2 p-3 text-body break-words whitespace-pre-wrap text-ink">
      {text}
    </p>
  );
}
