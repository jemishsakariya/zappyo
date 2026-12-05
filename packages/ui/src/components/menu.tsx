'use client';

import { DropdownMenu as MenuPrimitive } from 'radix-ui';
import type { ComponentProps, JSX } from 'react';

import { cn } from '../lib/cn.js';

/*
 * A menu that opens from a button, built on the Radix dropdown menu: arrow keys move between items, Enter
 * chooses, Esc closes and returns focus to the button, and typing a letter jumps to an item. For actions
 * and links only; a choice of values is a `Select`.
 */

/** The menu's state. Wraps a `MenuTrigger` and a `MenuContent`. */
export const Menu = MenuPrimitive.Root;
/** The button that opens the menu. Use `asChild` to keep our Button look. */
export const MenuTrigger = MenuPrimitive.Trigger;

/** The list of items, below the button and aligned to its end. */
export function MenuContent({
  className,
  align = 'end',
  sideOffset = 6,
  ...props
}: ComponentProps<typeof MenuPrimitive.Content>): JSX.Element {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-50 flex min-w-56 flex-col gap-0.5 rounded-lg border border-line bg-surf p-1.5 text-ink',
          className,
        )}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}

/** One action or link. Use `asChild` with a link; `onSelect` for an action. */
export function MenuItem({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Item>): JSX.Element {
  return (
    <MenuPrimitive.Item
      className={cn(
        'flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-body-sm font-semibold text-ink no-underline outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-surf2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-mute',
        className,
      )}
      {...props}
    />
  );
}

/** Text at the top of the menu that is not an item, such as the signed-in person's name. */
export function MenuLabel({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Label>): JSX.Element {
  return <MenuPrimitive.Label className={cn('flex flex-col px-2.5 py-2', className)} {...props} />;
}

/** A thin line between groups of items. */
export function MenuSeparator({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Separator>): JSX.Element {
  return <MenuPrimitive.Separator className={cn('my-1 h-px bg-line', className)} {...props} />;
}
