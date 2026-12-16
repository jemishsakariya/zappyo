'use client';

import type { AdminFaq } from '@zappyo/validation';
import type { JSX, RefObject } from 'react';

import { Dialog, DialogContent } from '@zappyo/ui';

import { AppForm, SwitchField, TextField, useAppForm } from '@/components/form';
import { RichTextField } from '@/components/rich-text';
import { UNSAVED_CHANGES_MESSAGE } from '@/hooks/use-unsaved-guard';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { FaqFormSchema, faqValuesOf, type FaqFormOutput, type FaqFormValues } from './faq-form';

const FIELD_LABELS = {
  question: 'Question',
  answerHtml: 'Answer',
  isVisible: 'Shown on the website',
};

type FaqItemDialogProps = {
  /** The question to change, or `null` for a new one. */
  faq: AdminFaq | null;
  /** Saves; a refusal stays in the dialog, on its field or in the error banner. */
  onSave: (values: FaqFormOutput) => Promise<void>;
  onClose: () => void;
  /** After someone else changed the question: the group loads again, and the dialog opens afresh. */
  onReloadLatest: () => Promise<void>;
  /** Shown, not changeable. */
  readOnly: boolean;
  returnFocusTo: RefObject<HTMLElement | null>;
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/** Adds a question or changes one: the question, its rich-text answer, and whether the website shows it. */
export function FaqItemDialog({
  faq,
  onSave,
  onClose,
  onReloadLatest,
  readOnly,
  returnFocusTo,
  fallbackFocusTo,
}: FaqItemDialogProps): JSX.Element {
  const form = useAppForm(FaqFormSchema, faqValuesOf(faq));
  const isNew = faq === null;

  async function save(values: FaqFormOutput): Promise<undefined> {
    await onSave(values);
    onClose();
    return undefined;
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && (!form.formState.isDirty || window.confirm(UNSAVED_CHANGES_MESSAGE))) {
          onClose();
        }
      }}
    >
      <DialogContent
        title={isNew ? 'New question' : 'Edit question'}
        description="The website shows the questions in the order of the list, each with its answer."
        className="max-w-160"
        onCloseAutoFocus={(event) => {
          const target =
            returnFocusTo.current?.isConnected === true
              ? returnFocusTo.current
              : fallbackFocusTo.current;
          if (target !== null) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <AppForm
          form={form}
          label={isNew ? 'New question' : 'Question'}
          onSave={save}
          saveLabel={isNew ? 'Add question' : 'Save'}
          savedMessage={`${isNew ? 'Question added' : 'Saved'}. ${WEBSITE_UPDATE_NOTE}`}
          fieldLabels={FIELD_LABELS}
          onCancel={onClose}
          onReloadLatest={onReloadLatest}
          readOnly={readOnly}
        >
          <TextField<FaqFormValues>
            name="question"
            label="Question"
            required
            autoComplete="off"
            readOnly={readOnly}
          />
          <RichTextField<FaqFormValues>
            name="answerHtml"
            label="Answer"
            required
            readOnly={readOnly}
          />
          <SwitchField<FaqFormValues>
            name="isVisible"
            label="Shown on the website"
            hint="A hidden question keeps its place and answer."
            readOnly={readOnly}
          />
        </AppForm>
      </DialogContent>
    </Dialog>
  );
}
