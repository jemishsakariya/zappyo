import { describe, expect, it } from 'vitest';

import { UpdateInboxItemBodySchema } from '../inbox/inbox.schemas.js';
import { CreateGameReportBodySchema } from '../game-reports/game-reports.schemas.js';
import { CreateContactMessageBodySchema } from '../contact/contact.schemas.js';
import { IdempotencyKeyHeadersSchema } from '../common/idempotency.js';
import {
  CreateSubmissionBodySchema,
  CreateSubmissionUploadBodySchema,
  ResendSubmissionVerificationBodySchema,
} from './submissions.schemas.js';
import { RejectSubmissionBodySchema } from './admin-submissions.schemas.js';

const VALID_SUBMISSION = {
  developerName: 'Tiny Owl Games',
  contactName: 'Asha Rao',
  email: ' Asha@Example.COM ',
  website: '',
  gameTitle: 'Owl Run',
  description: 'A small runner game about an owl who collects stars.',
  gameType: 'HTML5',
  supportedDevices: ['DESKTOP', 'PHONE'],
  hasDistributionRights: true,
  acceptedTerms: true,
  termsVersion: 'developer-terms@r3',
  botCheckToken: 'XXXX.DUMMY.TOKEN.XXXX',
};

describe('CreateSubmissionBodySchema', () => {
  it('accepts the form’s fields and lowercases the email', () => {
    const body = CreateSubmissionBodySchema.parse(VALID_SUBMISSION);
    expect(body.email).toBe('asha@example.com');
    expect(body.proposedCategories).toEqual([]);
    expect(body.thirdPartySdkDetails).toBe('');
  });

  it('refuses a missing rights confirmation or terms agreement', () => {
    expect(
      CreateSubmissionBodySchema.safeParse({ ...VALID_SUBMISSION, hasDistributionRights: false })
        .success,
    ).toBe(false);
    expect(
      CreateSubmissionBodySchema.safeParse({ ...VALID_SUBMISSION, acceptedTerms: undefined })
        .success,
    ).toBe(false);
  });

  it('needs the external address for an EXTERNAL_IFRAME game', () => {
    const result = CreateSubmissionBodySchema.safeParse({
      ...VALID_SUBMISSION,
      gameType: 'EXTERNAL_IFRAME',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['externalUrl']);
    expect(
      CreateSubmissionBodySchema.safeParse({
        ...VALID_SUBMISSION,
        gameType: 'EXTERNAL_IFRAME',
        externalUrl: 'https://games.example.com/owl-run',
      }).success,
    ).toBe(true);
  });

  it('refuses plain http addresses, unknown fields and a malformed terms version', () => {
    expect(
      CreateSubmissionBodySchema.safeParse({ ...VALID_SUBMISSION, website: 'http://example.com' })
        .success,
    ).toBe(false);
    expect(
      CreateSubmissionBodySchema.safeParse({ ...VALID_SUBMISSION, status: 'APPROVED' }).success,
    ).toBe(false);
    expect(
      CreateSubmissionBodySchema.safeParse({ ...VALID_SUBMISSION, termsVersion: 'v1' }).success,
    ).toBe(false);
  });
});

describe('CreateSubmissionUploadBodySchema', () => {
  it('needs a .zip name for the game and an image type for the icon', () => {
    expect(
      CreateSubmissionUploadBodySchema.safeParse({
        role: 'GAME_ZIP',
        fileName: 'game.rar',
        sizeBytes: 10,
      }).success,
    ).toBe(false);
    expect(
      CreateSubmissionUploadBodySchema.safeParse({
        role: 'ICON',
        fileName: 'icon.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 10,
      }).success,
    ).toBe(false);
    expect(
      CreateSubmissionUploadBodySchema.safeParse({
        role: 'SCREENSHOT',
        fileName: 'shot.png',
        mimeType: 'image/png',
        sizeBytes: 10,
      }).success,
    ).toBe(true);
  });
});

describe('ResendSubmissionVerificationBodySchema', () => {
  it('takes a verify token or a submission with its upload token', () => {
    const token = 'a'.repeat(43);
    expect(ResendSubmissionVerificationBodySchema.safeParse({ token }).success).toBe(true);
    expect(
      ResendSubmissionVerificationBodySchema.safeParse({
        submissionId: '01938f6e-7a1c-7000-8000-000000000001',
        uploadToken: token,
      }).success,
    ).toBe(true);
    expect(ResendSubmissionVerificationBodySchema.safeParse({}).success).toBe(false);
  });
});

describe('review and inbox bodies', () => {
  it('refuses a rejection without a reason', () => {
    expect(RejectSubmissionBodySchema.safeParse({ reason: '   ' }).success).toBe(false);
  });

  it('refuses an inbox edit that changes nothing', () => {
    expect(
      UpdateInboxItemBodySchema.safeParse({ updatedAt: '2026-12-16T10:00:00.000Z' }).success,
    ).toBe(false);
    expect(
      UpdateInboxItemBodySchema.safeParse({
        status: 'RESOLVED',
        updatedAt: '2026-12-16T10:00:00.000Z',
      }).success,
    ).toBe(true);
  });

  it('checks the report reason and the viewport', () => {
    expect(CreateGameReportBodySchema.safeParse({ reason: 'BORING' }).success).toBe(false);
    expect(
      CreateGameReportBodySchema.safeParse({ reason: 'NOT_LOADING', viewport: '1280 by 720' })
        .success,
    ).toBe(false);
    expect(
      CreateGameReportBodySchema.safeParse({
        reason: 'COPYRIGHT',
        reporterEmail: '',
        viewport: '1280x720',
      }).success,
    ).toBe(true);
  });

  it('checks the contact inquiry key format', () => {
    const message = {
      name: 'Asha',
      email: 'asha@example.com',
      subject: 'Hello',
      message: 'A question about advertising.',
    };
    expect(
      CreateContactMessageBodySchema.safeParse({ ...message, inquiryType: 'ADVERTISING' }).success,
    ).toBe(true);
    expect(
      CreateContactMessageBodySchema.safeParse({ ...message, inquiryType: 'advertising' }).success,
    ).toBe(false);
  });

  it('needs a UUID Idempotency-Key', () => {
    expect(IdempotencyKeyHeadersSchema.safeParse({ 'idempotency-key': 'abc' }).success).toBe(false);
    expect(
      IdempotencyKeyHeadersSchema.safeParse({
        'idempotency-key': '6f1c1d0e-7b0e-4c55-9f1a-0d2b3c4d5e6f',
      }).success,
    ).toBe(true);
  });
});
