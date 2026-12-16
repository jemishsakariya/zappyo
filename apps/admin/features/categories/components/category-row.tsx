'use client';

import { Star } from 'lucide-react';
import type { AdminCategory } from '@zappyo/validation';
import type { JSX } from 'react';

import { RowActionsMenu } from '@/components/data-table/row-actions-menu';
import type { RowAction } from '@/components/data-table';
import type { SortableTreeItemControls } from '@/components/sortable';
import { StatusBadge } from '@/components/status-badge';
import { NoindexMarker } from '@/features/seo';
import { routes } from '@/lib/routes';

type CategoryRowProps = {
  category: AdminCategory;
  /** The tree's moves for this row, offered in its menu as well as by dragging. */
  controls: SortableTreeItemControls;
  /** Shows or hides the category on the website; the screen reports the result. */
  onToggleVisible: (category: AdminCategory) => void;
  /** Features the category, or stops featuring it; the screen reports the result. */
  onToggleFeatured: (category: AdminCategory) => void;
  /** Opens the merge dialog; `opener` is the row's menu button, for focus to come back to. */
  onMerge: (category: AdminCategory, opener: HTMLElement | null) => void;
  /** Opens the delete dialog. */
  onDelete: (category: AdminCategory, opener: HTMLElement | null) => void;
};

/** "1 game", "12 games". */
export function gamesText(count: number): string {
  return `${count} ${count === 1 ? 'game' : 'games'}`;
}

/** "12 games", with the published count when some are not live: "12 games, 9 published". */
export function gamesCountText({ gamesCount, allGamesCount }: AdminCategory): string {
  const total = gamesText(allGamesCount);
  return gamesCount === allGamesCount ? total : `${total}, ${gamesCount} published`;
}

/**
 * The row menu's actions: edit, show or hide, feature, then the moves the tree allows from here, and last,
 * after a divider, merge and delete.
 */
function categoryActions(
  category: AdminCategory,
  controls: SortableTreeItemControls,
  {
    onToggleVisible,
    onToggleFeatured,
    onMerge,
    onDelete,
  }: Pick<CategoryRowProps, 'onToggleVisible' | 'onToggleFeatured' | 'onMerge' | 'onDelete'>,
): RowAction[] {
  const actions: RowAction[] = [
    { label: 'Edit', href: routes.category(category.id) },
    {
      label: category.isVisible ? 'Hide' : 'Show',
      onSelect: () => {
        onToggleVisible(category);
      },
    },
    {
      label: category.isFeatured ? 'Stop featuring' : 'Feature',
      onSelect: () => {
        onToggleFeatured(category);
      },
    },
  ];
  const moves: Array<[string, (() => void) | null]> = [
    ['Move up', controls.moveUp],
    ['Move down', controls.moveDown],
    ['Move under the category above', controls.moveInto],
    ['Move out one level', controls.moveOut],
  ];
  for (const [label, move] of moves) {
    if (move !== null) {
      actions.push({ label, onSelect: move });
    }
  }
  actions.push(
    {
      label: 'Merge into another category…',
      destructive: true,
      onSelect: (opener) => {
        onMerge(category, opener);
      },
    },
    {
      label: 'Delete…',
      destructive: true,
      onSelect: (opener) => {
        onDelete(category, opener);
      },
    },
  );
  return actions;
}

/** One row of the categories tree: the name, its state and game count, and its menu. */
export function CategoryRow({
  category,
  controls,
  onToggleVisible,
  onToggleFeatured,
  onMerge,
  onDelete,
}: CategoryRowProps): JSX.Element {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-medium">{category.name}</span>
        <span className="truncate text-body-sm text-mute">/{category.slug}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {category.isFeatured ? (
          <span className="inline-flex items-center gap-1 text-body-sm text-acc">
            <Star aria-hidden="true" className="size-3.5" />
            Featured
          </span>
        ) : null}
        {category.isIndexable ? null : <NoindexMarker />}
        <StatusBadge kind="visibility" status={category.isVisible ? 'VISIBLE' : 'HIDDEN'} />
        <span className="text-body-sm text-mute tabular-nums">{gamesCountText(category)}</span>
        <RowActionsMenu
          rowLabel={category.name}
          actions={categoryActions(category, controls, {
            onToggleVisible,
            onToggleFeatured,
            onMerge,
            onDelete,
          })}
          onRun={(action, trigger) => {
            void action.onSelect?.(trigger);
          }}
        />
      </div>
    </div>
  );
}
