/**
 * Contracts of the public submission routes, `/v1/submissions…` (kyp/backend/api-design.md, submissions;
 * decision 0028). The developer has no account: the routes are authorised by tokens sent by email or
 * returned by create (only their SHA-256 hash is stored). A token travels in a body or in the
 * `x-submission-token` header, never in a query string, so it is not logged.
 */
import { z } from 'zod';

import { BotCheckTokenSchema } from '../common/bot-check.js';
import { EmailSchema } from '../common/email.js';
import { HttpsUrlSchema, Sha256HexSchema, UploadFileNameSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { SubmissionStatusSchema } from '../common/statuses.js';
import { GameTypeSchema, SupportedDeviceSchema } from '../games/game-enums.js';
import { MULTIPART_MAX_PARTS, UploadStatusSchema } from '../uploads/uploads.schemas.js';
import {
  SubmissionFileRoleSchema,
  SubmissionImageMimeTypeSchema,
  SubmissionsClosedReasonSchema,
} from './submission-enums.js';

/** The header that carries an `UPLOAD` token on the upload routes. */
export const SUBMISSION_TOKEN_HEADER = 'x-submission-token';

/** A token from an email link or from create: 32 random bytes in base64url (43 characters). */
export const SubmissionTokenSchema = z
  .string()
  .min(20, 'The link is not complete.')
  .max(200, 'The link is not valid.')
  .regex(/^[A-Za-z0-9_-]+$/, 'The link is not valid.');

export const SubmissionTokenHeadersSchema = z.object({
  [SUBMISSION_TOKEN_HEADER]: SubmissionTokenSchema,
});

/** The CMS page developers accept. Submissions stay closed until it is published (decision 0028 section 3). */
export const DEVELOPER_TERMS_PAGE_SLUG = 'developer-terms';

/** The terms version the form showed: `developer-terms@r<n>` (decision 0028 section 3). */
export const TermsVersionSchema = z.string().regex(/^developer-terms@r[1-9]\d{0,8}$/);

// ── GET /v1/submissions/config ─────────────────────────────────────────────────────────────────────────

export const SubmissionsConfigSchema = z.object({
  /** `submissions.isOpen` and the `developer-terms` page is published. */
  isOpen: z.boolean(),
  /** `null` while open. */
  closedReason: SubmissionsClosedReasonSchema.nullable(),
  /** The version the form must send back; `null` while the terms page is not published. */
  termsVersion: TermsVersionSchema.nullable(),
  allowedGameTypes: z.array(GameTypeSchema),
  maxZipBytes: z.number().int().min(1),
  maxImageBytes: z.number().int().min(1),
  maxScreenshots: z.number().int().min(0),
  imageMimeTypes: z.array(SubmissionImageMimeTypeSchema),
});

// ── POST /v1/submissions ───────────────────────────────────────────────────────────────────────────────

const LongTextSchema = z.string().trim().max(2_000, 'Use at most 2,000 characters.');

/** An optional address field: an empty field counts as none. */
const OptionalHttpsUrlSchema = z.union([z.literal(''), HttpsUrlSchema]).optional();

/**
 * Every field of the spec's form (section 12). Files are uploaded after create, with the upload token it
 * returns. An `EXTERNAL_IFRAME` game needs `externalUrl`; every other type needs a game ZIP, checked by
 * `uploads-finished`.
 */
export const CreateSubmissionBodySchema = z
  .strictObject({
    developerName: z
      .string()
      .trim()
      .min(1, 'Enter your name or your studio’s name.')
      .max(120, 'Use at most 120 characters.'),
    contactName: z
      .string()
      .trim()
      .min(1, 'Enter a contact name.')
      .max(120, 'Use at most 120 characters.'),
    email: EmailSchema,
    website: OptionalHttpsUrlSchema,
    gameTitle: z
      .string()
      .trim()
      .min(1, 'Enter the game’s title.')
      .max(120, 'Use at most 120 characters.'),
    description: z
      .string()
      .trim()
      .min(20, 'Describe the game in at least 20 characters.')
      .max(5_000, 'Use at most 5,000 characters.'),
    gameType: GameTypeSchema,
    proposedCategories: z
      .array(z.string().trim().min(1).max(60, 'Use at most 60 characters.'))
      .max(5, 'Choose at most 5 categories.')
      .default([]),
    externalUrl: OptionalHttpsUrlSchema,
    supportedDevices: z
      .array(SupportedDeviceSchema)
      .min(1, 'Choose at least one device.')
      .refine((devices) => new Set(devices).size === devices.length, 'Choose each device once.'),
    controls: LongTextSchema.default(''),
    licenseInfo: LongTextSchema.default(''),
    /** Existing ads or third-party SDKs in the game; empty means none. */
    thirdPartySdkDetails: LongTextSchema.default(''),
    additionalNotes: LongTextSchema.default(''),
    hasDistributionRights: z.literal(true, {
      message: 'Confirm that you have the right to distribute this game.',
    }),
    acceptedTerms: z.literal(true, { message: 'Agree to the developer terms.' }),
    /** The version the form showed; another current version is `409 TERMS_CHANGED`. */
    termsVersion: TermsVersionSchema,
    botCheckToken: BotCheckTokenSchema,
  })
  .refine((body) => body.gameType !== 'EXTERNAL_IFRAME' || (body.externalUrl ?? '') !== '', {
    message: 'Enter the address where the game runs.',
    path: ['externalUrl'],
  });

/** `201` from create. The upload token is shown once; the form keeps it in memory only. */
export const CreatedSubmissionSchema = z.object({
  submissionId: IdSchema,
  status: SubmissionStatusSchema,
  /** For the upload routes (`x-submission-token`), valid 24 hours. */
  uploadToken: SubmissionTokenSchema,
  uploadTokenExpiresAt: z.iso.datetime(),
});

export const SubmissionParamsSchema = z.object({ submissionId: IdSchema });

// ── Uploads, with the upload token (decision 0028 section 5) ────────────────────────────────────────

const DeclaredSizeSchema = z.number().int().min(1);

/** `POST /v1/submissions/{submissionId}/upload-sessions`: one file per session. */
export const CreateSubmissionUploadBodySchema = z.discriminatedUnion('role', [
  z.strictObject({
    role: z.literal('GAME_ZIP'),
    fileName: UploadFileNameSchema.refine((name) => /\.zip$/i.test(name), 'Choose a .zip file.'),
    sizeBytes: DeclaredSizeSchema,
    checksumSha256: Sha256HexSchema.optional(),
  }),
  z.strictObject({
    role: z.literal('ICON'),
    fileName: UploadFileNameSchema,
    mimeType: SubmissionImageMimeTypeSchema,
    sizeBytes: DeclaredSizeSchema,
  }),
  z.strictObject({
    role: z.literal('SCREENSHOT'),
    fileName: UploadFileNameSchema,
    mimeType: SubmissionImageMimeTypeSchema,
    sizeBytes: DeclaredSizeSchema,
  }),
]);

export const SubmissionUploadSessionParamsSchema = z.object({
  submissionId: IdSchema,
  uploadSessionId: IdSchema,
});

export const SubmissionUploadSessionSchema = z.object({
  id: IdSchema,
  role: SubmissionFileRoleSchema,
  status: UploadStatusSchema,
  fileName: z.string(),
  declaredSizeBytes: z.number().int().min(0),
  /** The size of every part but the last, and how many parts there are. */
  partSizeBytes: z.number().int().min(1),
  partCount: z.number().int().min(1),
  expiresAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

/** `GET …/upload-sessions/{uploadSessionId}`: the parts already uploaded, to resume. */
export const SubmissionUploadSessionDetailSchema = SubmissionUploadSessionSchema.extend({
  uploadedParts: z.array(
    z.object({
      partNumber: z.number().int().min(1).max(MULTIPART_MAX_PARTS),
      sizeBytes: z.number().int().min(0),
      etag: z.string(),
    }),
  ),
});

/** `POST …/parts`: signed `PUT` URLs (answered as `SignedUploadUrlsSchema`). */
export const SignSubmissionUploadPartsBodySchema = z.strictObject({
  partNumbers: z
    .array(z.number().int().min(1).max(MULTIPART_MAX_PARTS))
    .min(1)
    .max(100)
    .refine((numbers) => new Set(numbers).size === numbers.length, 'Each part may appear once.'),
});

/** `POST …/complete`: the parts with the ETags storage returned. */
export const CompleteSubmissionUploadBodySchema = z.strictObject({
  parts: z
    .array(
      z.strictObject({
        partNumber: z.number().int().min(1).max(MULTIPART_MAX_PARTS),
        etag: z.string().min(1).max(200),
      }),
    )
    .min(1)
    .max(MULTIPART_MAX_PARTS),
});

/** `200` from `…/complete`: the file row the upload became. */
export const CompletedSubmissionUploadSchema = z.object({
  uploadSessionId: IdSchema,
  fileId: IdSchema,
  role: SubmissionFileRoleSchema,
});

/** `POST …/uploads-finished`, and every public status change: where the submission now stands. */
export const SubmissionStatusResultSchema = z.object({
  submissionId: IdSchema,
  status: SubmissionStatusSchema,
});

// ── Email verification and status, with emailed tokens ──────────────────────────────────────────────

/** `POST /v1/submissions/verify-email`. */
export const VerifySubmissionEmailBodySchema = z.strictObject({ token: SubmissionTokenSchema });

export const VerifiedSubmissionSchema = SubmissionStatusResultSchema.extend({
  gameTitle: z.string(),
});

/**
 * `POST /v1/submissions/resend-verification`, with a bot-check token: by the verify link's token (used or
 * expired links included) or, from the form's "Check your email" state, by the submission and its upload
 * token. Always `202 { sent: true }` for a pending submission, so it reveals nothing else.
 */
export const ResendSubmissionVerificationBodySchema = z.union([
  z.strictObject({ token: SubmissionTokenSchema, botCheckToken: BotCheckTokenSchema }),
  z.strictObject({
    submissionId: IdSchema,
    uploadToken: SubmissionTokenSchema,
    botCheckToken: BotCheckTokenSchema,
  }),
]);

export const VerificationResentSchema = z.object({ sent: z.literal(true) });

/** `POST /v1/submissions/status` and `POST /v1/submissions/status/upload-token`: the `STATUS` token. */
export const SubmissionStatusTokenBodySchema = z.strictObject({ token: SubmissionTokenSchema });

/** A file as the developer sees it: no scan details. */
export const PublicSubmissionFileSchema = z.object({
  id: IdSchema,
  role: SubmissionFileRoleSchema,
  fileName: z.string(),
  sizeBytes: z.number().int().min(0),
});

/** What the developer's status page shows. Internal notes and scan details are never included. */
export const PublicSubmissionStatusSchema = z.object({
  submissionId: IdSchema,
  gameTitle: z.string(),
  gameType: GameTypeSchema,
  status: SubmissionStatusSchema,
  submittedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The newest change request, while the status is `CHANGES_REQUESTED`. */
  changeRequestMessage: z.string().nullable(),
  /** The reason sent to the developer, once `REJECTED`. */
  rejectionReason: z.string().nullable(),
  /** Whether the page offers the upload area (`CHANGES_REQUESTED`). */
  canUpload: z.boolean(),
  files: z.array(PublicSubmissionFileSchema),
  /** Status changes, oldest first, without reasons. */
  history: z.array(z.object({ status: SubmissionStatusSchema, at: z.iso.datetime() })),
});

/** `POST /v1/submissions/status/upload-token`: a fresh upload token after changes were requested. */
export const SubmissionUploadTokenSchema = z.object({
  submissionId: IdSchema,
  uploadToken: SubmissionTokenSchema,
  expiresAt: z.iso.datetime(),
});

export type SubmissionsConfig = z.infer<typeof SubmissionsConfigSchema>;
export type CreateSubmissionBody = z.infer<typeof CreateSubmissionBodySchema>;
export type CreateSubmissionInput = z.input<typeof CreateSubmissionBodySchema>;
export type CreatedSubmission = z.infer<typeof CreatedSubmissionSchema>;
export type CreateSubmissionUploadBody = z.infer<typeof CreateSubmissionUploadBodySchema>;
export type SubmissionUploadSession = z.infer<typeof SubmissionUploadSessionSchema>;
export type SubmissionUploadSessionDetail = z.infer<typeof SubmissionUploadSessionDetailSchema>;
export type SignSubmissionUploadPartsBody = z.infer<typeof SignSubmissionUploadPartsBodySchema>;
export type CompleteSubmissionUploadBody = z.infer<typeof CompleteSubmissionUploadBodySchema>;
export type CompletedSubmissionUpload = z.infer<typeof CompletedSubmissionUploadSchema>;
export type SubmissionStatusResult = z.infer<typeof SubmissionStatusResultSchema>;
export type VerifySubmissionEmailBody = z.infer<typeof VerifySubmissionEmailBodySchema>;
export type VerifiedSubmission = z.infer<typeof VerifiedSubmissionSchema>;
export type ResendSubmissionVerificationBody = z.infer<
  typeof ResendSubmissionVerificationBodySchema
>;
export type SubmissionStatusTokenBody = z.infer<typeof SubmissionStatusTokenBodySchema>;
export type PublicSubmissionFile = z.infer<typeof PublicSubmissionFileSchema>;
export type PublicSubmissionStatus = z.infer<typeof PublicSubmissionStatusSchema>;
export type SubmissionUploadToken = z.infer<typeof SubmissionUploadTokenSchema>;
