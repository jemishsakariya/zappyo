/**
 * The database enums and the contract enums in @zappyo/validation are written twice (the Prisma schema and
 * the Zod lists). This test fails when they drift apart (P2-BE-02), including the order, which the admin
 * panel uses for its lists.
 */
import {
  AGE_CLASSIFICATIONS,
  BUILD_PROCESSING_STAGES,
  BUILD_STATUSES,
  CONTENT_REVISION_ENTITY_TYPES,
  CONTENT_STATUSES,
  DEVICE_CLASSES,
  EXTERNAL_CHECK_STATUSES,
  FAQ_SCOPES,
  GAME_MEDIA_ROLES,
  GAME_ORIENTATIONS,
  GAME_STATUSES,
  GAME_REPORT_REASONS,
  GAME_TYPES,
  HOMEPAGE_SECTION_TYPES,
  INBOX_EVENT_KINDS,
  INBOX_PRIORITIES,
  INBOX_STATUSES,
  INTEGRATION_METHODS,
  MEDIA_KINDS,
  MEDIA_STATUSES,
  NAVIGATION_LINK_TYPES,
  NAVIGATION_LOCATIONS,
  SEO_ENTITY_TYPES,
  SEO_REPORT_TYPES,
  SUBMISSION_FILE_ROLES,
  SUBMISSION_PREVIEW_STATUSES,
  SUBMISSION_REVIEW_KINDS,
  SUBMISSION_SCAN_STATUSES,
  SUBMISSION_STATUSES,
  SUBMISSION_TOKEN_PURPOSES,
  TRAFFIC_SOURCES,
  UPLOAD_KINDS,
  UPLOAD_PURPOSES,
  UPLOAD_STATUSES,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import * as databaseEnums from './generated/prisma/enums.js';

const PAIRS = [
  { name: 'GameStatus', database: databaseEnums.GameStatus, contract: GAME_STATUSES },
  { name: 'BuildStatus', database: databaseEnums.BuildStatus, contract: BUILD_STATUSES },
  {
    name: 'BuildProcessingStage',
    database: databaseEnums.BuildProcessingStage,
    contract: BUILD_PROCESSING_STAGES,
  },
  {
    name: 'IntegrationMethod',
    database: databaseEnums.IntegrationMethod,
    contract: INTEGRATION_METHODS,
  },
  { name: 'GameType', database: databaseEnums.GameType, contract: GAME_TYPES },
  {
    name: 'ExternalCheckStatus',
    database: databaseEnums.ExternalCheckStatus,
    contract: EXTERNAL_CHECK_STATUSES,
  },
  {
    name: 'AgeClassification',
    database: databaseEnums.AgeClassification,
    contract: AGE_CLASSIFICATIONS,
  },
  { name: 'GameOrientation', database: databaseEnums.GameOrientation, contract: GAME_ORIENTATIONS },
  { name: 'GameMediaRole', database: databaseEnums.GameMediaRole, contract: GAME_MEDIA_ROLES },
  { name: 'MediaKind', database: databaseEnums.MediaKind, contract: MEDIA_KINDS },
  { name: 'MediaStatus', database: databaseEnums.MediaStatus, contract: MEDIA_STATUSES },
  { name: 'UploadPurpose', database: databaseEnums.UploadPurpose, contract: UPLOAD_PURPOSES },
  { name: 'UploadKind', database: databaseEnums.UploadKind, contract: UPLOAD_KINDS },
  { name: 'UploadStatus', database: databaseEnums.UploadStatus, contract: UPLOAD_STATUSES },
  { name: 'ContentStatus', database: databaseEnums.ContentStatus, contract: CONTENT_STATUSES },
  {
    name: 'HomepageSectionType',
    database: databaseEnums.HomepageSectionType,
    contract: HOMEPAGE_SECTION_TYPES,
  },
  { name: 'SeoEntityType', database: databaseEnums.SeoEntityType, contract: SEO_ENTITY_TYPES },
  { name: 'SeoReportType', database: databaseEnums.SeoReportType, contract: SEO_REPORT_TYPES },
  {
    name: 'ContentRevisionEntityType',
    database: databaseEnums.ContentRevisionEntityType,
    contract: CONTENT_REVISION_ENTITY_TYPES,
  },
  { name: 'FaqScope', database: databaseEnums.FaqScope, contract: FAQ_SCOPES },
  {
    name: 'NavigationLocation',
    database: databaseEnums.NavigationLocation,
    contract: NAVIGATION_LOCATIONS,
  },
  {
    name: 'NavigationLinkType',
    database: databaseEnums.NavigationLinkType,
    contract: NAVIGATION_LINK_TYPES,
  },
  {
    name: 'SubmissionStatus',
    database: databaseEnums.SubmissionStatus,
    contract: SUBMISSION_STATUSES,
  },
  {
    name: 'SubmissionFileRole',
    database: databaseEnums.SubmissionFileRole,
    contract: SUBMISSION_FILE_ROLES,
  },
  {
    name: 'SubmissionScanStatus',
    database: databaseEnums.SubmissionScanStatus,
    contract: SUBMISSION_SCAN_STATUSES,
  },
  {
    name: 'SubmissionPreviewStatus',
    database: databaseEnums.SubmissionPreviewStatus,
    contract: SUBMISSION_PREVIEW_STATUSES,
  },
  {
    name: 'SubmissionReviewKind',
    database: databaseEnums.SubmissionReviewKind,
    contract: SUBMISSION_REVIEW_KINDS,
  },
  {
    name: 'SubmissionTokenPurpose',
    database: databaseEnums.SubmissionTokenPurpose,
    contract: SUBMISSION_TOKEN_PURPOSES,
  },
  { name: 'InboxStatus', database: databaseEnums.InboxStatus, contract: INBOX_STATUSES },
  { name: 'InboxPriority', database: databaseEnums.InboxPriority, contract: INBOX_PRIORITIES },
  { name: 'InboxEventKind', database: databaseEnums.InboxEventKind, contract: INBOX_EVENT_KINDS },
  {
    name: 'GameReportReason',
    database: databaseEnums.GameReportReason,
    contract: GAME_REPORT_REASONS,
  },
  { name: 'AnalyticsDevice', database: databaseEnums.AnalyticsDevice, contract: DEVICE_CLASSES },
  { name: 'TrafficSource', database: databaseEnums.TrafficSource, contract: TRAFFIC_SOURCES },
];

describe('database enums', () => {
  it.each(PAIRS)('$name has the same values, in the same order, as @zappyo/validation', (pair) => {
    expect(Object.values(pair.database)).toEqual([...pair.contract]);
  });
});
