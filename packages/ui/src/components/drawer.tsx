'use client';

import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useRef, type ComponentProps, type JSX, type ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { IconButton } from './icon-button.js';

/*
 * A panel that slides in from the left edge over a dimmed page: the phone menu. Built on the Radix dialog,
 * so it traps focus and closes on Esc and on a tap outside. It needs no Radix trigger: it returns focus to
 * whatever had it when the drawer opened (the menu button, which also drives the desktop sidebar).
 */

/** The drawer's state (`open`, `onOpenChange`). Wraps a `DrawerContent`. */
export const Drawer = DialogPrimitive.Root;

export type DrawerContentProps = ComponentProps<typeof DialogPrimitive.Content> & {
  /** The name of the drawer for screen readers, such as "Menu". Not shown. */
  title: string;
  /** The name of the close button. */
  closeLabel: string;
  children?: ReactNode;
};

/** The drawer panel: 232px wide, full height, with a close button at the top. */
export function DrawerContent({
  title,
  closeLabel,
  children,
  className,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: DrawerContentProps): JSX.Element {
  const opener = useRef<HTMLElement | null>(null);

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-30 bg-stage/70" />
      <DialogPrimitive.Content
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          opener.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
          onOpenAutoFocus?.(event);
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          if (!event.defaultPrevented) {
            event.preventDefault();
            opener.current?.focus();
          }
        }}
        className={cn(
          'fixed inset-y-0 left-0 z-30 flex w-58 max-w-[calc(100vw-56px)] flex-col overflow-y-auto border-r border-line bg-surf text-ink',
          className,
        )}
        {...props}
      >
        <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
        <div className="flex h-16 shrink-0 items-center px-2.5">
          <DialogPrimitive.Close asChild>
            <IconButton aria-label={closeLabel}>
              <X />
            </IconButton>
          </DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
