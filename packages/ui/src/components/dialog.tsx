'use client';

import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ComponentProps, JSX, ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { IconButton } from './icon-button.js';

/*
 * A modal dialog built on Radix: it traps focus, closes on Esc and on a click outside, returns focus to
 * the button that opened it, and hides the page from screen readers while open.
 */

/** The dialog's state. Wraps a `DialogTrigger` and a `DialogContent`. */
export const Dialog = DialogPrimitive.Root;
/** The button that opens the dialog. Use `asChild` to keep our Button look. */
export const DialogTrigger = DialogPrimitive.Trigger;
/** Closes the dialog. Use `asChild` to keep our Button look. */
export const DialogClose = DialogPrimitive.Close;

export type DialogContentProps = ComponentProps<typeof DialogPrimitive.Content> & {
  /** The heading of the dialog, read when it opens. */
  title: string;
  /** One line under the title, also read when it opens. */
  description?: string;
  /**
   * Show the Close button (the default). A dialog that must be answered, such as "Sign in again", hides it
   * and also ignores Esc and clicks outside (`onEscapeKeyDown`, `onInteractOutside`).
   */
  showClose?: boolean;
  children?: ReactNode;
};

/** The panel of the dialog, over a dimmed page. */
export function DialogContent({
  title,
  description,
  showClose = true,
  children,
  className,
  ...props
}: DialogContentProps): JSX.Element {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-stage/70" />
      <DialogPrimitive.Content
        {...(description === undefined ? { 'aria-describedby': undefined } : {})}
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-120 -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-3xl bg-surf p-6 text-ink',
          className,
        )}
        {...props}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <DialogPrimitive.Title className="text-title-section">{title}</DialogPrimitive.Title>
            {description === undefined ? null : (
              <DialogPrimitive.Description className="text-body text-mute">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          {showClose && (
            <DialogPrimitive.Close asChild>
              <IconButton aria-label="Close" shape="round">
                <X />
              </IconButton>
            </DialogPrimitive.Close>
          )}
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
