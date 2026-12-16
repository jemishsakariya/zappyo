import {
  fillTitleTemplate,
  MediaAssetSummarySchema,
  SiteOriginSchema,
  SiteVerificationSchema,
  TitleTemplateSchema,
  TrustedDomainSchema,
  ValidationIssueSchema,
  type AdminSeoSettings,
  type SaveAdminSeoSettingsBody,
  type SeoTitleTemplateKey,
} from '@zappyo/validation';
import { z } from 'zod';

import { ApiError, isApiError } from '@/services/api-error';

/*
 * The SEO settings form (P4-AD-03, `/seo/settings`): the title templates, the default description and
 * social image, the canonical address, the verification codes, the trusted link hosts and the indexing
 * rules of categories and tags. The whole `seo` group is sent on every save, as the API replaces it; the
 * robots paths are kept as loaded (the Robots screen edits them, P4-AD-05).
 */

/** What each template is for, and the title its example fills in. */
export const TITLE_TEMPLATES: ReadonlyArray<{
  key: SeoTitleTemplateKey;
  label: string;
  exampleTitle: string;
}> = [
  { key: 'home', label: 'Homepage', exampleTitle: '' },
  { key: 'game', label: 'Game pages', exampleTitle: 'Car Racing' },
  { key: 'category', label: 'Category pages', exampleTitle: 'Racing' },
  { key: 'tag', label: 'Tag pages', exampleTitle: 'Multiplayer' },
  { key: 'collection', label: 'Collection pages', exampleTitle: 'Best racing games' },
  { key: 'list', label: 'Lists such as New Games', exampleTitle: 'New Games' },
  { key: 'page', label: 'Website pages', exampleTitle: 'About us' },
  { key: 'blogPost', label: 'Blog posts', exampleTitle: 'Five tips for faster laps' },
];

export const TITLE_PLACEHOLDER = '{title}';
const MAX_HOSTS = 200;

/** A template; every page type but the homepage must show the page's own title. */
function templateField(needsTitle: boolean) {
  return z
    .string()
    .trim()
    .min(1, 'Enter a title template.')
    .max(120, 'Use at most 120 characters.')
    .refine((template) => TitleTemplateSchema.safeParse(template).success, {
      message: 'Use only {title}, {siteName} and {tagline} in braces.',
    })
    .refine((template) => !needsTitle || template.includes(TITLE_PLACEHOLDER), {
      message: 'Add {title}, or every page of this kind gets the same title.',
    });
}

function verificationField(engine: string) {
  return z
    .string()
    .trim()
    .refine((code) => SiteVerificationSchema.safeParse(code).success, {
      message: `Paste only the ${engine} code (letters, digits, - and _), without the meta tag around it.`,
    });
}

function gamesCountField() {
  return z
    .number({ message: 'Enter a number of games.' })
    .int('Enter a whole number of games.')
    .min(0, 'Use 0 games or more.')
    .max(1_000, 'Use at most 1,000 games.');
}

/** The lines of a text box that hold something, trimmed. */
function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/** Trusted hosts, one per line: each line is checked on its own, so the message names the wrong one. */
export const HostLinesSchema = z
  .string()
  .superRefine((text, context) => {
    const lines = linesOf(text);
    if (lines.length > MAX_HOSTS) {
      context.addIssue({ code: 'custom', message: `Use at most ${MAX_HOSTS} hosts.` });
      return;
    }
    const seen = new Set<string>();
    lines.forEach((line, index) => {
      const host = TrustedDomainSchema.safeParse(line);
      if (!host.success) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: use a host name such as partner.example, without https:// or a path.`,
        });
      } else if (seen.has(host.data)) {
        context.addIssue({
          code: 'custom',
          message: `Line ${index + 1}: ${host.data} is there twice.`,
        });
      } else {
        seen.add(host.data);
      }
    });
  })
  .transform((text) => linesOf(text).map((line) => line.toLowerCase()));

export const SeoSettingsFormSchema = z.object({
  titleTemplates: z.object({
    home: templateField(false),
    game: templateField(true),
    category: templateField(true),
    tag: templateField(true),
    collection: templateField(true),
    list: templateField(true),
    page: templateField(true),
    blogPost: templateField(true),
  } satisfies Record<SeoTitleTemplateKey, z.ZodType>),
  defaultDescription: z.string().trim().max(300, 'Use at most 300 characters.'),
  defaultSocialImage: MediaAssetSummarySchema.nullable(),
  /** `''` means the website's own address. */
  canonicalOrigin: z
    .string()
    .trim()
    .refine((origin) => origin === '' || SiteOriginSchema.safeParse(origin).success, {
      message:
        'Use the address only, such as https://zappyo.games, without a path or a / at the end.',
    }),
  googleSiteVerification: verificationField('Google'),
  bingSiteVerification: verificationField('Bing'),
  trustedLinkHosts: HostLinesSchema,
  categoryMinGamesToIndex: gamesCountField(),
  tagMinGamesToIndex: gamesCountField(),
});

export type SeoSettingsValues = z.input<typeof SeoSettingsFormSchema>;
export type SeoSettingsOutput = z.output<typeof SeoSettingsFormSchema>;

/** The form's values for the saved group. */
export function seoSettingsValuesOf(loaded: AdminSeoSettings): SeoSettingsValues {
  const { values } = loaded;
  return {
    titleTemplates: { ...values.titleTemplates },
    defaultDescription: values.defaultDescription,
    defaultSocialImage: loaded.defaultSocialImage,
    canonicalOrigin: values.canonicalOrigin ?? '',
    googleSiteVerification: values.googleSiteVerification,
    bingSiteVerification: values.bingSiteVerification,
    trustedLinkHosts: values.trustedLinkHosts.join('\n'),
    categoryMinGamesToIndex: values.categoryMinGamesToIndex,
    tagMinGamesToIndex: values.tagMinGamesToIndex,
  };
}

/** The save body: the whole group, from the version the form loaded. */
export function seoSettingsBody(
  values: SeoSettingsOutput,
  loaded: AdminSeoSettings,
): SaveAdminSeoSettingsBody {
  return {
    values: {
      titleTemplates: values.titleTemplates,
      defaultDescription: values.defaultDescription,
      defaultSocialImageMediaId: values.defaultSocialImage?.id ?? null,
      canonicalOrigin: values.canonicalOrigin === '' ? null : values.canonicalOrigin,
      googleSiteVerification: values.googleSiteVerification,
      bingSiteVerification: values.bingSiteVerification,
      trustedLinkHosts: values.trustedLinkHosts,
      categoryMinGamesToIndex: values.categoryMinGamesToIndex,
      tagMinGamesToIndex: values.tagMinGamesToIndex,
      robotsDisallowedPaths: loaded.values.robotsDisallowedPaths,
    },
    updatedAt: loaded.updatedAt,
  };
}

/** "Car Racing | Zappyo": a template filled the way the API fills it, for the example under its box. */
export function templateExample(
  template: string,
  exampleTitle: string,
  site: AdminSeoSettings['site'],
): string {
  return fillTitleTemplate(template, { title: exampleTitle, ...site });
}

/** The API's field name, as the form calls it. */
function formFieldOf(path: string): string {
  const field = path.replace(/^values\./, '');
  return field === 'defaultSocialImageMediaId' ? 'defaultSocialImage' : field;
}

/** A `400` is given back with the form's field names, so its messages land on the fields. */
export function withSeoSettingsFieldNames(error: unknown): unknown {
  if (!isApiError(error, 'VALIDATION_ERROR')) {
    return error;
  }
  const issues = z.array(ValidationIssueSchema).safeParse(error.details);
  if (!issues.success) {
    return error;
  }
  return new ApiError({
    status: error.status,
    code: error.code,
    message: error.message,
    requestId: error.requestId,
    details: issues.data.map((issue) => ({ ...issue, path: formFieldOf(issue.path) })),
  });
}
