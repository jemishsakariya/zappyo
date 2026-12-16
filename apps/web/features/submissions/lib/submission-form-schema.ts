import {
  CreateSubmissionBodySchema,
  GameTypeSchema,
  type CreateSubmissionBody,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The submission form's rules: the shared contract (`CreateSubmissionBodySchema`, the same one the API
 * checks) for every field, with a few differences for the form's own controls. The game type starts
 * empty, the proposed categories are typed as one line separated by commas, the two checkboxes start
 * unticked, and the terms version and the bot-check token are added when the form is sent.
 */

const shape = CreateSubmissionBodySchema.shape;

/** "Puzzle, Arcade ,, Racing" → ["Puzzle", "Arcade", "Racing"]. */
export function splitCategories(text: string): string[] {
  return text
    .split(',')
    .map((category) => category.trim())
    .filter((category) => category !== '');
}

/** The categories line, checked with the contract's rules; one message for the field. */
const CategoriesLineSchema = z.string().transform((text, context) => {
  const parsed = shape.proposedCategories.safeParse(splitCategories(text));
  if (!parsed.success) {
    context.addIssue({
      code: 'custom',
      message: parsed.error.issues[0]?.message ?? 'Check the categories.',
    });
    return z.NEVER;
  }
  return parsed.data;
});

export const SubmissionFormSchema = z
  .object({
    developerName: shape.developerName,
    contactName: shape.contactName,
    email: shape.email,
    website: shape.website,
    gameTitle: shape.gameTitle,
    description: shape.description,
    gameType: z.string().min(1, 'Choose the game’s type.').pipe(GameTypeSchema),
    proposedCategories: CategoriesLineSchema,
    externalUrl: shape.externalUrl,
    supportedDevices: shape.supportedDevices,
    controls: shape.controls,
    licenseInfo: shape.licenseInfo,
    thirdPartySdkDetails: shape.thirdPartySdkDetails,
    additionalNotes: shape.additionalNotes,
    // A checkbox holds `false` until ticked; the contract then wants exactly `true`.
    hasDistributionRights: z.boolean().pipe(shape.hasDistributionRights),
    acceptedTerms: z.boolean().pipe(shape.acceptedTerms),
  })
  // The contract's own rule, here too so its message shows next to the field before anything is sent.
  .refine((values) => values.gameType !== 'EXTERNAL_IFRAME' || (values.externalUrl ?? '') !== '', {
    message: 'Enter the address where the game runs.',
    path: ['externalUrl'],
  });

/** What the form's controls hold. */
export type SubmissionFormInput = z.input<typeof SubmissionFormSchema>;
/** What the form sends, before the terms version and the bot-check token are added. */
export type SubmissionFormValues = z.output<typeof SubmissionFormSchema>;

export const EMPTY_SUBMISSION_FORM: SubmissionFormInput = {
  developerName: '',
  contactName: '',
  email: '',
  website: '',
  gameTitle: '',
  description: '',
  gameType: '',
  proposedCategories: '',
  externalUrl: '',
  supportedDevices: [],
  controls: '',
  licenseInfo: '',
  thirdPartySdkDetails: '',
  additionalNotes: '',
  hasDistributionRights: false,
  acceptedTerms: false,
};

/** The body `POST /v1/submissions` takes. */
export function submissionBody(
  values: SubmissionFormValues,
  termsVersion: string,
  botCheckToken: string,
): CreateSubmissionBody {
  return { ...values, termsVersion, botCheckToken };
}
