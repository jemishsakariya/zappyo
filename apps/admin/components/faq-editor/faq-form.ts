import { CreateFaqBodySchema, plainTextOfHtml, type AdminFaq } from '@zappyo/validation';
import { z } from 'zod';

/*
 * The form of one FAQ question (P4-AD-14). The API takes any answer up to 20,000 characters, an empty one
 * too; the admin panel asks for an answer with some text or a picture, as an empty answer under a question
 * helps no one.
 */

/** True when the answer shows something once its tags are gone: text, or a picture. */
export function hasAnswer(html: string): boolean {
  return plainTextOfHtml(html).trim() !== '' || /<img\b/i.test(html);
}

export const FaqFormSchema = z.object({
  question: CreateFaqBodySchema.shape.question,
  answerHtml: CreateFaqBodySchema.shape.answerHtml.refine(hasAnswer, 'Enter the answer.'),
  isVisible: z.boolean(),
});

export type FaqFormValues = z.input<typeof FaqFormSchema>;
export type FaqFormOutput = z.output<typeof FaqFormSchema>;

/** The form's values: the question as saved, or an empty question shown on the website. */
export function faqValuesOf(faq: AdminFaq | null): FaqFormValues {
  if (faq === null) {
    return { question: '', answerHtml: '', isVisible: true };
  }
  return { question: faq.question, answerHtml: faq.answerHtml, isVisible: faq.isVisible };
}
