'use client';

import {
  NAVIGATION_MENU_MAX_ITEMS,
  type AdminNavigationItem,
  type AdminNavigationMenu,
  type NavigationItemInput,
} from '@zappyo/validation';
import { Plus, TriangleAlert } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import type { RowAction } from '@/components/data-table';
import { RowActionsMenu } from '@/components/data-table/row-actions-menu';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';
import { Switch } from '@/components/form';
import { SortableList, type SortableItemControls } from '@/components/sortable';
import { StatusBadge } from '@/components/status-badge';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useReloadMenus, useReplaceItems } from '../api/navigation.queries';
import {
  isTargetHidden,
  itemDestination,
  itemInputFrom,
  itemInputOf,
  type ItemFormOutput,
} from '../lib/menu-items';

import { MenuItemDialog } from './menu-item-dialog';

/** The open dialog: a new item, editing one, or the delete question, and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit' | 'delete'; itemId: string; opener: HTMLElement | null };

type ItemRowProps = {
  item: AdminNavigationItem;
  controls: SortableItemControls;
  busy: boolean;
  onToggleVisible: (item: AdminNavigationItem) => void;
  onOpen: (kind: 'edit' | 'delete', item: AdminNavigationItem, opener: HTMLElement | null) => void;
};

/** One item: its label (opens it), where it leads, its marks, the show/hide switch and the menu. */
function ItemRow({ item, controls, busy, onToggleVisible, onOpen }: ItemRowProps): JSX.Element {
  const actions: RowAction[] = [
    {
      label: 'Edit…',
      onSelect: (opener) => {
        onOpen('edit', item, opener);
      },
    },
  ];
  if (controls.moveUp !== null) {
    actions.push({ label: 'Move up', onSelect: controls.moveUp });
  }
  if (controls.moveDown !== null) {
    actions.push({ label: 'Move down', onSelect: controls.moveDown });
  }
  actions.push({
    label: 'Delete…',
    destructive: true,
    onSelect: (opener) => {
      onOpen('delete', item, opener);
    },
  });

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          className="truncate text-start text-body font-medium hover:underline focus-visible:underline"
          onClick={(event) => {
            onOpen('edit', item, event.currentTarget);
          }}
        >
          {item.label}
        </button>
        <span className="truncate text-body-sm text-mute">{itemDestination(item)}</span>
        {isTargetHidden(item) ? (
          <span className="flex items-center gap-1.5 text-body-sm text-ink">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-warning" />
            Not public: the website leaves this item out until it is published.
          </span>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        {item.isVisible ? null : <StatusBadge kind="visibility" status="HIDDEN" />}
        <Switch
          checked={item.isVisible}
          disabled={busy}
          aria-label={`Show ${item.label} on the website`}
          onCheckedChange={() => {
            onToggleVisible(item);
          }}
        />
        <RowActionsMenu
          rowLabel={item.label}
          actions={actions}
          onRun={(action, trigger) => {
            void action.onSelect?.(trigger);
          }}
        />
      </div>
    </div>
  );
}

type MenuCardProps = {
  menu: AdminNavigationMenu;
  /** The menu's own menu: Edit… and Delete…. */
  actions: readonly RowAction[];
};

/**
 * One menu (a footer section) on `/navigation` (P4-AD-16): its title, a Hidden badge, its menu, and its
 * items in order. Every change sends the whole list with the menu's `updatedAt`, as the API saves it.
 */
export function MenuCard({ menu, actions }: MenuCardProps): JSX.Element {
  const replace = useReplaceItems();
  const reload = useReloadMenus();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const [reloads, setReloads] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const isFull = menu.items.length >= NAVIGATION_MENU_MAX_ITEMS;
  const chosen =
    open === null || open.kind === 'new'
      ? undefined
      : menu.items.find((item) => item.id === open.itemId);

  async function save(items: NavigationItemInput[]): Promise<void> {
    await replace.mutateAsync({ menuId: menu.id, body: { items, updatedAt: menu.updatedAt } });
  }

  /** The items with `item` replaced by `next`. */
  function withItem(item: AdminNavigationItem, next: NavigationItemInput): NavigationItemInput[] {
    return menu.items.map((each) => (each.id === item.id ? next : itemInputOf(each)));
  }

  function toggleVisible(item: AdminNavigationItem): void {
    const isVisible = !item.isVisible;
    save(withItem(item, { ...itemInputOf(item), isVisible })).then(
      () => {
        toast.success(
          `${item.label} is ${isVisible ? 'shown on' : 'hidden from'} the website. ${WEBSITE_UPDATE_NOTE}`,
        );
      },
      (error: unknown) => {
        toast.error(error, `${item.label} could not be changed. Please try again.`);
      },
    );
  }

  function close(): void {
    setOpen(null);
  }

  return (
    <section
      aria-labelledby={`menu-${menu.id}`}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surf p-5"
    >
      <div className="flex flex-wrap items-start gap-3">
        <h2
          id={`menu-${menu.id}`}
          ref={heading}
          tabIndex={-1}
          className="min-w-0 flex-1 text-title-small text-ink outline-none"
        >
          {menu.title}
        </h2>
        {menu.isVisible ? null : <StatusBadge kind="visibility" status="HIDDEN" />}
        <RowActionsMenu
          rowLabel={menu.title}
          actions={actions}
          onRun={(action, trigger) => {
            void action.onSelect?.(trigger);
          }}
        />
      </div>
      {menu.items.length === 0 ? (
        <p className="text-body-sm text-mute">No items yet.</p>
      ) : (
        <SortableList
          label={`Items of ${menu.title}`}
          items={menu.items}
          getId={(item) => item.id}
          getLabel={(item) => item.label}
          disabled={replace.isPending}
          onReorder={async (orderedIds) => {
            const byId = new Map(menu.items.map((item) => [item.id, item]));
            await save(orderedIds.flatMap((id) => byId.get(id) ?? []).map(itemInputOf));
          }}
          renderItem={(item, controls) => (
            <ItemRow
              item={item}
              controls={controls}
              busy={replace.isPending}
              onToggleVisible={toggleVisible}
              onOpen={(kind, picked, opener) => {
                setOpen({ kind, itemId: picked.id, opener });
              }}
            />
          )}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="soft"
          disabled={isFull}
          onClick={(event) => {
            setOpen({ kind: 'new', opener: event.currentTarget });
          }}
        >
          <Plus aria-hidden="true" />
          Add an item
        </Button>
        {isFull ? (
          <p className="text-body-sm text-mute">
            A menu holds at most {NAVIGATION_MENU_MAX_ITEMS} items. Delete one to add another.
          </p>
        ) : null}
      </div>
      {open?.kind === 'new' ? (
        <MenuItemDialog
          item={null}
          location={menu.location}
          onSave={(values: ItemFormOutput) =>
            save([...menu.items.map(itemInputOf), itemInputFrom(values, menu.location)])
          }
          onClose={close}
          onReloadLatest={reload}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <MenuItemDialog
          key={reloads}
          item={chosen}
          location={menu.location}
          onSave={(values) => save(withItem(chosen, itemInputFrom(values, menu.location)))}
          onClose={close}
          onReloadLatest={async () => {
            await reload();
            setReloads((count) => count + 1);
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'delete' && chosen !== undefined ? (
        <ConfirmDialog
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              close();
            }
          }}
          title={`Delete "${chosen.label}"?`}
          description={`The item leaves ${menu.title} on the website.`}
          confirmLabel="Delete item"
          tone="danger"
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
          onConfirm={async () => {
            await save(menu.items.filter((item) => item.id !== chosen.id).map(itemInputOf));
            toast.success(`${chosen.label} deleted. ${WEBSITE_UPDATE_NOTE}`);
          }}
        />
      ) : null}
    </section>
  );
}
