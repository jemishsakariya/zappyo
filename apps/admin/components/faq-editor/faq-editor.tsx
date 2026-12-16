'use client';

import { FAQ_GROUP_MAX_QUESTIONS, type AdminFaq } from '@zappyo/validation';
import { Plus } from 'lucide-react';
import { useState, type JSX, type RefObject } from 'react';

import { Button } from '@zappyo/ui';

import type { RowAction } from '@/components/data-table';
import { RowActionsMenu } from '@/components/data-table/row-actions-menu';
import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { Switch } from '@/components/form';
import { SortableList, type SortableItemControls } from '@/components/sortable';
import { StatusBadge } from '@/components/status-badge';

import { FaqItemDialog } from './faq-item-dialog';
import type { FaqFormOutput } from './faq-form';

/*
 * The FAQ editor (P4-AD-14; kyp/adminpanel/screens.md, faqs): the questions of one FAQ group in their
 * public order. Drag a question, or use its menu, to move it; the switch shows or hides it; a dialog adds or
 * changes one. Every change saves at once through the callbacks, as the API saves each question on its own.
 * Used by `/faqs` and by the game and category editors.
 */

type FaqEditorProps = {
  /** Names the list for screen readers: "Questions of Site FAQ". */
  label: string;
  /** Every question of the group, hidden ones too, in order. */
  faqs: readonly AdminFaq[];
  /** Shown, not changeable: no grips, switches or menu, and the dialog only shows the question. */
  readOnly?: boolean | undefined;
  /** Off while another change of the group is saving. */
  busy?: boolean | undefined;
  onAdd: (values: FaqFormOutput) => Promise<void>;
  onChange: (faq: AdminFaq, values: FaqFormOutput) => Promise<void>;
  onToggleVisible: (faq: AdminFaq) => void;
  onDelete: (faq: AdminFaq) => Promise<void>;
  /** Saves every id in the new order; a rejected promise puts the list back. */
  onReorder: (faqIds: string[]) => Promise<void>;
  /** Loads the group again after a stale save. */
  onReloadLatest: () => Promise<void>;
  /** Gets focus when the button that opened a dialog is gone (after a delete): the group's heading. */
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/** The open dialog: a new question, editing one, or the delete question, and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit' | 'delete'; faqId: string; opener: HTMLElement | null };

type FaqRowProps = {
  faq: AdminFaq;
  controls: SortableItemControls;
  readOnly: boolean;
  busy: boolean;
  onToggleVisible: (faq: AdminFaq) => void;
  onOpen: (kind: 'edit' | 'delete', faq: AdminFaq, opener: HTMLElement | null) => void;
};

/** One question: the question (opens it), a Hidden badge, the show/hide switch and the row menu. */
function FaqRow({
  faq,
  controls,
  readOnly,
  busy,
  onToggleVisible,
  onOpen,
}: FaqRowProps): JSX.Element {
  const actions: RowAction[] = [
    {
      label: 'Edit…',
      onSelect: (opener) => {
        onOpen('edit', faq, opener);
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
      onOpen('delete', faq, opener);
    },
  });

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <button
        type="button"
        className={`min-w-0 flex-1 truncate text-start text-body font-medium hover:underline focus-visible:underline ${faq.isVisible ? '' : 'text-mute'}`}
        onClick={(event) => {
          onOpen('edit', faq, event.currentTarget);
        }}
      >
        {faq.question}
      </button>
      <div className="flex items-center gap-3">
        {faq.isVisible ? null : <StatusBadge kind="visibility" status="HIDDEN" />}
        {readOnly ? null : (
          <>
            <Switch
              checked={faq.isVisible}
              disabled={busy}
              aria-label={`Show "${faq.question}" on the website`}
              onCheckedChange={() => {
                onToggleVisible(faq);
              }}
            />
            <RowActionsMenu
              rowLabel={faq.question}
              actions={actions}
              onRun={(action, trigger) => {
                void action.onSelect?.(trigger);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

export function FaqEditor({
  label,
  faqs,
  readOnly = false,
  busy = false,
  onAdd,
  onChange,
  onToggleVisible,
  onDelete,
  onReorder,
  onReloadLatest,
  fallbackFocusTo,
}: FaqEditorProps): JSX.Element {
  const [open, setOpen] = useState<OpenDialog | null>(null);
  // Counts the reloads after a stale save: a new count opens the edit dialog afresh on the latest question.
  const [reloads, setReloads] = useState(0);
  const isFull = faqs.length >= FAQ_GROUP_MAX_QUESTIONS;
  // Read from the list as it is now, so the dialogs show what another admin changed meanwhile.
  const chosen =
    open === null || open.kind === 'new' ? undefined : faqs.find((faq) => faq.id === open.faqId);

  function close(): void {
    setOpen(null);
  }

  return (
    <div className="flex flex-col gap-3">
      {faqs.length === 0 ? (
        <p className="text-body-sm text-mute">No questions yet.</p>
      ) : (
        <SortableList
          label={label}
          items={faqs}
          getId={(faq) => faq.id}
          getLabel={(faq) => faq.question}
          onReorder={onReorder}
          disabled={readOnly || busy}
          renderItem={(faq, controls) => (
            <FaqRow
              faq={faq}
              controls={controls}
              readOnly={readOnly}
              busy={busy}
              onToggleVisible={onToggleVisible}
              onOpen={(kind, item, opener) => {
                setOpen({ kind, faqId: item.id, opener });
              }}
            />
          )}
        />
      )}
      {readOnly ? null : (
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
            Add a question
          </Button>
          {isFull ? (
            <p className="text-body-sm text-mute">
              A group holds at most {FAQ_GROUP_MAX_QUESTIONS} questions. Delete one to add another.
            </p>
          ) : null}
        </div>
      )}
      {open?.kind === 'new' ? (
        <FaqItemDialog
          faq={null}
          readOnly={false}
          onSave={onAdd}
          onClose={close}
          onReloadLatest={onReloadLatest}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={fallbackFocusTo}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <FaqItemDialog
          key={reloads}
          faq={chosen}
          readOnly={readOnly}
          onSave={(values) => onChange(chosen, values)}
          onClose={close}
          onReloadLatest={async () => {
            await onReloadLatest();
            setReloads((count) => count + 1);
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={fallbackFocusTo}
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
          title={`Delete "${chosen.question}"?`}
          description="The question and its answer disappear from the website. This cannot be undone."
          confirmLabel="Delete question"
          tone="danger"
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={fallbackFocusTo}
          onConfirm={() => onDelete(chosen)}
        />
      ) : null}
    </div>
  );
}
