'use client';

import { Ellipsis } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useRef, type JSX } from 'react';

import { IconButton, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@zappyo/ui';

import type { RowAction } from './types';

type RowActionsMenuProps = {
  /** Names the row for screen readers: "Actions for Car Racing". */
  rowLabel: string;
  actions: readonly RowAction[];
  /** Called with the menu button for an action that runs (it may need to ask first). */
  onRun: (action: RowAction, trigger: HTMLElement | null) => void;
};

/**
 * The three-dot menu at the end of a row (kyp/adminpanel/ui-ux.md section 4): links and actions in the
 * feature's order, then the destructive ones in the danger colour after a divider.
 */
export function RowActionsMenu({
  rowLabel,
  actions,
  onRun,
}: RowActionsMenuProps): JSX.Element | null {
  const triggerRef = useRef<HTMLButtonElement>(null);
  if (actions.length === 0) {
    return null;
  }
  const safe = actions.filter((action) => action.destructive !== true);
  const destructive = actions.filter((action) => action.destructive === true);
  function item(action: RowAction): JSX.Element {
    if (action.href !== undefined) {
      return (
        <MenuItem key={action.label} asChild>
          {action.fullPageLoad === true ? (
            <a href={action.href}>{action.label}</a>
          ) : (
            <Link href={action.href}>{action.label}</Link>
          )}
        </MenuItem>
      );
    }
    return (
      <MenuItem
        key={action.label}
        className={action.destructive === true ? 'text-danger' : undefined}
        onSelect={() => {
          onRun(action, triggerRef.current);
        }}
      >
        {action.label}
      </MenuItem>
    );
  }

  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton ref={triggerRef} aria-label={`Actions for ${rowLabel}`} className="size-8">
          <Ellipsis />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        {safe.map(item)}
        {safe.length > 0 && destructive.length > 0 ? <MenuSeparator /> : null}
        {destructive.map((action) => (
          <Fragment key={action.label}>{item(action)}</Fragment>
        ))}
      </MenuContent>
    </Menu>
  );
}
