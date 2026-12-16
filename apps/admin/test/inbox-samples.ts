import type {
  AdminContactSubmission,
  AdminGameReport,
  InboxEvent,
  ListContactSubmissionsQuery,
  ListGameReportsQuery,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/** Samples of the contact and game reports inboxes (P6-AD-06, P6-AD-07) for component tests. */

const RITA = { id: '0190f0e8-7c3a-7d6e-9b1a-000000000001', displayName: 'Rita Support' };

/** A history event; `NOTE` by Rita unless told otherwise. */
export function sampleInboxEvent(overrides: Partial<InboxEvent> = {}): InboxEvent {
  return {
    id: 'event-1',
    kind: 'NOTE',
    fromValue: null,
    toValue: null,
    message: 'Looking into it.',
    admin: RITA,
    createdAt: '2026-12-15T10:00:00.000Z',
    ...overrides,
  };
}

/** A new contact message with no history. */
export function sampleContactMessage(
  overrides: Partial<AdminContactSubmission> = {},
): AdminContactSubmission {
  return {
    id: 'message-1',
    name: 'Mia Visitor',
    email: 'mia@example.test',
    subject: 'The game does not start',
    inquiryType: 'GAME_PROBLEM',
    inquiryTypeLabel: 'A problem with a game',
    status: 'NEW',
    priority: 'NORMAL',
    createdAt: '2026-12-15T09:00:00.000Z',
    updatedAt: '2026-12-15T09:00:00.000Z',
    message: 'Hello,\nthe racing game stays black.',
    resolution: '',
    resolvedAt: null,
    handledBy: null,
    userAgent: 'Mozilla/5.0',
    events: [],
    ...overrides,
  };
}

/** A new report about a published game. */
export function sampleGameReport(overrides: Partial<AdminGameReport> = {}): AdminGameReport {
  return {
    id: 'report-1',
    game: {
      id: 'game-1',
      title: 'Rocket Run',
      slug: 'rocket-run',
      status: 'PUBLISHED',
      isDisabled: false,
    },
    reason: 'COPYRIGHT',
    status: 'NEW',
    priority: 'HIGH',
    similarOpenCount: 1,
    createdAt: '2026-12-15T09:00:00.000Z',
    updatedAt: '2026-12-15T09:00:00.000Z',
    message: 'This is <b>my</b> game.',
    reporterEmail: 'owner@example.test',
    buildId: null,
    pageUrl: 'https://site.example.test/games/rocket-run',
    viewport: '1280x720',
    userAgent: 'Mozilla/5.0',
    resolution: '',
    resolvedAt: null,
    resolvedBy: null,
    events: [],
    ...overrides,
  };
}

/** One page of rows, as the list routes answer it, filtered by status the way the API does. */
export function inboxPage<Row extends { status: string; priority: string }>(
  rows: readonly Row[],
  params: Pick<ListContactSubmissionsQuery | ListGameReportsQuery, 'page' | 'pageSize'> & {
    status?: string | undefined;
    priority?: string | undefined;
  },
): ListResult<Row> {
  const matching = rows.filter(
    (row) =>
      (params.status === undefined ||
        (params.status === 'OPEN'
          ? row.status === 'NEW' || row.status === 'IN_PROGRESS'
          : row.status === params.status)) &&
      (params.priority === undefined || row.priority === params.priority),
  );
  const start = (params.page - 1) * params.pageSize;
  return {
    data: matching.slice(start, start + params.pageSize),
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / params.pageSize),
    },
  };
}
