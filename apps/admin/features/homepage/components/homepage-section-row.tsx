'use client';

import type { AdminHomepageSection, HomepageSectionTypeInfo } from '@zappyo/validation';
import type { JSX } from 'react';

import type { RowAction } from '@/components/data-table';
import { RowActionsMenu } from '@/components/data-table/row-actions-menu';
import { Switch } from '@/components/form';
import type { SortableItemControls } from '@/components/sortable';

import { sectionSummary } from '../lib/section-types';

type HomepageSectionRowProps = {
  section: AdminHomepageSection;
  /** The section's type as the API describes it, for the summary. */
  info: HomepageSectionTypeInfo | undefined;
  /** The list's moves for this row, offered in its menu as well as by dragging. */
  controls: SortableItemControls;
  /** Off while a change is saving. */
  disabled: boolean;
  onToggleVisible: (section: AdminHomepageSection) => void;
  /** Opens the edit dialog; `opener` gets focus back. */
  onEdit: (section: AdminHomepageSection, opener: HTMLElement | null) => void;
  /** Asks, then deletes. */
  onDelete: (section: AdminHomepageSection, opener: HTMLElement | null) => void;
};

/** One homepage section in the list: title, summary, the show/hide switch and the row menu. */
export function HomepageSectionRow({
  section,
  info,
  controls,
  disabled,
  onToggleVisible,
  onEdit,
  onDelete,
}: HomepageSectionRowProps): JSX.Element {
  const actions: RowAction[] = [
    {
      label: 'Edit…',
      onSelect: (opener) => {
        onEdit(section, opener);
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
      onDelete(section, opener);
    },
  });

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          className="truncate text-start text-body font-medium hover:underline focus-visible:underline"
          onClick={(event) => {
            onEdit(section, event.currentTarget);
          }}
        >
          {section.title}
        </button>
        <span className="truncate text-body-sm text-mute">{sectionSummary(section, info)}</span>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-body-sm text-mute" aria-hidden="true">
          {section.isVisible ? 'Shown' : 'Hidden'}
        </span>
        <Switch
          checked={section.isVisible}
          disabled={disabled}
          aria-label={`Show ${section.title} on the homepage`}
          onCheckedChange={() => {
            onToggleVisible(section);
          }}
        />
        <RowActionsMenu
          rowLabel={section.title}
          actions={actions}
          onRun={(action, trigger) => {
            void action.onSelect?.(trigger);
          }}
        />
      </div>
    </div>
  );
}
