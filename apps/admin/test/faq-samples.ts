import type { AdminFaq, AdminFaqGroup } from '@zappyo/validation';

/** Sample FAQ groups for the FAQ tests (P4-AD-14). Ids are UUID v7, as `IdSchema` asks. */

export const SITE_GROUP_ID = '01900000-0000-7000-8000-000000000401';
export const GAME_GROUP_ID = '01900000-0000-7000-8000-000000000402';
export const GAME_ID = '01900000-0000-7000-8000-000000000403';
export const FAQ_IDS = [
  '01900000-0000-7000-8000-000000000411',
  '01900000-0000-7000-8000-000000000412',
  '01900000-0000-7000-8000-000000000413',
] as const;

export function sampleFaq(overrides: Partial<AdminFaq> = {}): AdminFaq {
  return {
    id: FAQ_IDS[0],
    groupId: SITE_GROUP_ID,
    question: 'Are the games free?',
    answerHtml: '<p>Yes, every game is free to play.</p>',
    isVisible: true,
    sortOrder: 0,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

/** Three questions in order; the last is hidden. */
export function sampleFaqs(groupId = SITE_GROUP_ID): AdminFaq[] {
  return [
    sampleFaq({ groupId }),
    sampleFaq({
      id: FAQ_IDS[1],
      groupId,
      question: 'Do I need an account?',
      answerHtml: '<p>No.</p>',
      sortOrder: 1,
    }),
    sampleFaq({
      id: FAQ_IDS[2],
      groupId,
      question: 'Can I play offline?',
      answerHtml: '<p>Not yet.</p>',
      isVisible: false,
      sortOrder: 2,
    }),
  ];
}

export function sampleFaqGroup(overrides: Partial<AdminFaqGroup> = {}): AdminFaqGroup {
  return {
    id: SITE_GROUP_ID,
    scope: 'GLOBAL',
    gameId: null,
    categoryId: null,
    ownerName: null,
    title: 'Playing on Zappyo',
    isVisible: true,
    sortOrder: 0,
    faqs: sampleFaqs(),
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

/** A hidden game group with one question. */
export function sampleGameFaqGroup(overrides: Partial<AdminFaqGroup> = {}): AdminFaqGroup {
  return sampleFaqGroup({
    id: GAME_GROUP_ID,
    scope: 'GAME',
    gameId: GAME_ID,
    ownerName: 'Pixel Racer',
    title: 'Pixel Racer questions',
    isVisible: false,
    faqs: [sampleFaq({ id: FAQ_IDS[0], groupId: GAME_GROUP_ID, question: 'How do I drift?' })],
    ...overrides,
  });
}
