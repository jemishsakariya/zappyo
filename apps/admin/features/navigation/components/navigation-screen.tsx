'use client';

import {
  NavigationLocationSchema,
  type AdminNavigationMenu,
  type NavigationLocation,
} from '@zappyo/validation';
import { Menu, Plus } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';
import { z } from 'zod';

import { Button, EmptyState, Skeleton, cn } from '@zappyo/ui';

import type { RowAction } from '@/components/data-table';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useDeleteMenu, useNavigationMenus, useReloadMenus } from '../api/navigation.queries';
import { LOCATION_TABS, menuWordOf } from '../lib/menu-items';

import { MenuCard } from './menu-card';
import { MenuDialog } from './menu-dialog';

/** The chosen place, kept in the URL (`?location=FOOTER`); the header when there is none. */
const NavigationQuerySchema = z.object({ location: NavigationLocationSchema.default('HEADER') });

const NO_MENUS: readonly AdminNavigationMenu[] = [];

type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit' | 'delete'; menuId: string; opener: HTMLElement | null };

/** The places as tabs: one is shown at a time. */
function LocationTabs({
  current,
  onChoose,
}: {
  current: NavigationLocation;
  onChoose: (location: NavigationLocation) => void;
}): JSX.Element {
  return (
    <nav aria-label="Menu places" className="border-b border-line">
      <ul className="-mb-px flex flex-wrap gap-1">
        {LOCATION_TABS.map(({ location, label }) => (
          <li key={location}>
            <button
              type="button"
              aria-current={location === current ? 'page' : undefined}
              className={cn(
                'inline-flex h-10 items-center border-b-2 px-3 text-body-sm font-medium',
                location === current
                  ? 'border-acc text-ink'
                  : 'border-transparent text-mute hover:border-line hover:text-ink',
              )}
              onClick={() => {
                onChoose(location);
              }}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * `/navigation` (P4-AD-16; kyp/adminpanel/screens.md): the menus of the website's header, sidebar, footer
 * and social links, one place at a time. Each menu (a footer section) lists its items in order: drag or
 * use the row menu to move them, the switch to show or hide them. An item that points at something not
 * public is marked, as the website leaves it out. Every change saves at once.
 */
export function NavigationScreen(): JSX.Element {
  const table = useUrlTableState(NavigationQuerySchema);
  const location = table.params.location;
  const tab = LOCATION_TABS.find((item) => item.location === location);
  const word = menuWordOf(location);
  const menus = useNavigationMenus();
  const remove = useDeleteMenu();
  const reload = useReloadMenus();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const [reloads, setReloads] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = (menus.data ?? NO_MENUS).filter((menu) => menu.location === location);
  const chosen =
    open === null || open.kind === 'new'
      ? undefined
      : shown.find((menu) => menu.id === open.menuId);

  function close(): void {
    setOpen(null);
  }

  function actionsFor(menu: AdminNavigationMenu): RowAction[] {
    return [
      {
        label: `Edit ${word}…`,
        onSelect: (opener) => {
          setOpen({ kind: 'edit', menuId: menu.id, opener });
        },
      },
      {
        label: `Delete ${word}…`,
        destructive: true,
        onSelect: (opener) => {
          setOpen({ kind: 'delete', menuId: menu.id, opener });
        },
      },
    ];
  }

  const newButton = (
    <Button
      variant="accent"
      onClick={(event) => {
        setOpen({ kind: 'new', opener: event.currentTarget });
      }}
    >
      <Plus aria-hidden="true" />
      New {word}
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Navigation"
        headingRef={heading}
        description="The menus of the website. Each change saves at once."
        actions={newButton}
      />
      <LocationTabs
        current={location}
        onChoose={(next) => {
          setOpen(null);
          table.setFilter('location', next === 'HEADER' ? null : next);
        }}
      />
      <p className="text-body-sm text-mute">{tab?.description}</p>
      {menus.isPending ? (
        <LoadingRegion label="Loading the menus">
          <Skeleton aria-hidden="true" className="h-48" />
        </LoadingRegion>
      ) : null}
      {menus.isError ? (
        <LoadErrorState
          subject="the menus"
          error={menus.error}
          onRetry={() => {
            void menus.refetch();
          }}
        />
      ) : null}
      {menus.isSuccess && shown.length === 0 ? (
        <EmptyState
          icon={<Menu />}
          title={`No ${word} here yet`}
          description="The website shows no links in this place."
          action={newButton}
        />
      ) : null}
      {shown.map((menu) => (
        <MenuCard key={menu.id} menu={menu} actions={actionsFor(menu)} />
      ))}
      {open?.kind === 'new' ? (
        <MenuDialog
          menu={null}
          location={location}
          onClose={close}
          onReloadLatest={reload}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <MenuDialog
          key={reloads}
          menu={chosen}
          location={location}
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
          title={`Delete "${chosen.title}"?`}
          description={`The ${word} and its ${String(chosen.items.length)} items leave the website. This cannot be undone.`}
          confirmLabel={`Delete ${word}`}
          tone="danger"
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
          onConfirm={async () => {
            await remove.mutateAsync(chosen.id);
            toast.success(`${chosen.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
          }}
        />
      ) : null}
    </div>
  );
}
