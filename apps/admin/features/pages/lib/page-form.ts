import { CreatePageBodySchema, PageSlugSchema, type AdminPage } from '@zappyo/validation';
import { z } from 'zod';

/*
 * The page editor's values and status rules (P4-AD-09). The status changes only through the actions
 * (publish, schedule, unpublish), never through the form.
 */

/**
 * The form's fields: the create body's, with the slug always filled in (it follows the title), and the
 * tick that clears the legal-review mark of a starter text.
 */
export const PageFormSchema = CreatePageBodySchema.pick({
  title: true,
  contentHtml: true,
  showInHeader: true,
  showInFooter: true,
}).extend({
  slug: PageSlugSchema,
  legalReviewDone: z.boolean(),
});

export type PageValues = z.input<typeof PageFormSchema>;
export type PageOutput = z.output<typeof PageFormSchema>;

export const PAGE_FIELD_LABELS = {
  title: 'Title',
  slug: 'Slug',
  contentHtml: 'Content',
  showInHeader: 'Header menu',
  showInFooter: 'Footer menu',
  legalReviewDone: 'Legal review',
};

export const EMPTY_PAGE: PageValues = {
  title: '',
  slug: '',
  contentHtml: '',
  showInHeader: false,
  showInFooter: false,
  legalReviewDone: false,
};

export function pageValuesOf(page: AdminPage): PageValues {
  return {
    title: page.title,
    slug: page.slug,
    contentHtml: page.contentHtml,
    showInHeader: page.showInHeader,
    showInFooter: page.showInFooter,
    legalReviewDone: false,
  };
}

/** The fields both saves send. The editor document is not sent: the editor works in HTML. */
export function pageFieldsOf(values: PageOutput): {
  title: string;
  slug: string;
  contentHtml: string;
  showInHeader: boolean;
  showInFooter: boolean;
} {
  return {
    title: values.title,
    slug: values.slug,
    contentHtml: values.contentHtml,
    showInHeader: values.showInHeader,
    showInFooter: values.showInFooter,
  };
}
