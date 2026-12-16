'use client';

import type { AdminFaq, AdminFaqGroup, UpdateFaqBody } from '@zappyo/validation';
import { useRef, type JSX } from 'react';

import type { RowAction } from '@/components/data-table';
import { RowActionsMenu } from '@/components/data-table/row-actions-menu';
import { FaqEditor, type FaqFormOutput } from '@/components/faq-editor';
import { toast } from '@/components/feedback/toast-store';
import { StatusBadge } from '@/components/status-badge';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useCreateFaq,
  useDeleteFaq,
  useReloadFaqGroups,
  useReorderFaqs,
  useUpdateFaq,
} from '../api/faqs.queries';
import { groupPlace } from '../lib/faq-scopes';

type FaqGroupCardProps = {
  group: AdminFaqGroup;
  /** Shown, not changeable. */
  readOnly?: boolean | undefined;
  /** The group's own menu (Edit group…, Delete group…); none when left out. */
  actions?: readonly RowAction[] | undefined;
  /** `h3` inside a section that has its own `h2` (the game and category editors). */
  headingLevel?: 'h2' | 'h3' | undefined;
};

/** Only the fields the admin changed, with the `updatedAt` the question was read with. */
function changesOf(faq: AdminFaq, values: FaqFormOutput): UpdateFaqBody | null {
  const body: UpdateFaqBody = { updatedAt: faq.updatedAt };
  let changed = false;
  if (values.question !== faq.question) {
    body.question = values.question;
    changed = true;
  }
  if (values.answerHtml !== faq.answerHtml) {
    body.answerHtml = values.answerHtml;
    changed = true;
  }
  if (values.isVisible !== faq.isVisible) {
    body.isVisible = values.isVisible;
    changed = true;
  }
  return changed ? body : null;
}

/**
 * One FAQ group (P4-AD-14): its title, where it shows, a Hidden badge, its menu, and its questions in the
 * `FaqEditor`. Each question change saves at once. Used by `/faqs` and by the game and category editors.
 */
export function FaqGroupCard({
  group,
  readOnly = false,
  actions,
  headingLevel = 'h2',
}: FaqGroupCardProps): JSX.Element {
  const Heading = headingLevel;
  const heading = useRef<HTMLHeadingElement>(null);
  const create = useCreateFaq();
  const update = useUpdateFaq();
  const reorder = useReorderFaqs();
  const remove = useDeleteFaq();
  const reload = useReloadFaqGroups();

  function toggleVisible(faq: AdminFaq): void {
    const isVisible = !faq.isVisible;
    update.mutate(
      { faqId: faq.id, body: { isVisible, updatedAt: faq.updatedAt } },
      {
        onSuccess: () => {
          toast.success(
            `"${faq.question}" is ${isVisible ? 'shown on' : 'hidden from'} the website. ${WEBSITE_UPDATE_NOTE}`,
          );
        },
        onError: (error) => {
          toast.error(error, `"${faq.question}" could not be changed. Please try again.`);
        },
      },
    );
  }

  return (
    <section
      aria-labelledby={`faq-group-${group.id}`}
      className="flex flex-col gap-4 rounded-lg border border-line bg-surf p-5"
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Heading
            id={`faq-group-${group.id}`}
            ref={heading}
            tabIndex={-1}
            className="text-title-small text-ink outline-none"
          >
            {group.title}
          </Heading>
          <p className="text-body-sm text-mute">{groupPlace(group)}</p>
        </div>
        {group.isVisible ? null : <StatusBadge kind="visibility" status="HIDDEN" />}
        {actions === undefined || actions.length === 0 ? null : (
          <RowActionsMenu
            rowLabel={group.title}
            actions={actions}
            onRun={(action, trigger) => {
              void action.onSelect?.(trigger);
            }}
          />
        )}
      </div>
      <FaqEditor
        label={`Questions of ${group.title}`}
        faqs={group.faqs}
        readOnly={readOnly}
        busy={update.isPending}
        fallbackFocusTo={heading}
        onAdd={async (values) => {
          await create.mutateAsync({ groupId: group.id, body: values });
        }}
        onChange={async (faq, values) => {
          const body = changesOf(faq, values);
          if (body !== null) {
            await update.mutateAsync({ faqId: faq.id, body });
          }
        }}
        onToggleVisible={toggleVisible}
        onDelete={async (faq) => {
          await remove.mutateAsync(faq.id);
          toast.success(`"${faq.question}" deleted. ${WEBSITE_UPDATE_NOTE}`);
        }}
        onReorder={async (faqIds) => {
          await reorder.mutateAsync({ groupId: group.id, faqIds });
        }}
        onReloadLatest={reload}
      />
    </section>
  );
}
