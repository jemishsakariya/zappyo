import type {
  AdminGame,
  AdminSeoMetadata,
  GameStatus,
  IntegrationMethod,
  PermissionKey,
  PublishRequirementKey,
} from '@zappyo/validation';

import type { GameEditorTab } from '@/lib/routes';

import { requirementTab } from './editor-tabs';

/*
 * The Publication tab's rules, pure (kyp/adminpanel/game-management-flow.md Steps 6, 7 and 12): the lines of
 * the publish checklist, the hints that do not block, and which status actions each status offers
 * (kyp/backend/game-pipeline.md section 11, "Status changes").
 */

/** One required line of the checklist: the requirement keys it stands for. */
type ChecklistLineSpec = {
  keys: readonly PublishRequirementKey[];
  label: (method: IntegrationMethod) => string;
};

const CHECKLIST: readonly ChecklistLineSpec[] = [
  { keys: ['title', 'slug'], label: () => 'Title and slug' },
  {
    keys: ['shortDescription', 'longDescription'],
    label: () => 'Short description and long description',
  },
  { keys: ['primaryCategory'], label: () => 'At least one category, with one marked primary' },
  {
    keys: ['licenseInfo', 'licenseConfirmed'],
    label: () => 'Licensing information and the distribution rights confirmation',
  },
  { keys: ['icon', 'thumbnail'], label: () => 'Icon and thumbnail' },
  {
    keys: ['activeBuild'],
    label: (method) =>
      method === 'EXTERNAL_URL' ? 'A game address that passed the check' : 'A ready active build',
  },
  {
    keys: ['supportedDevices', 'orientation'],
    label: () => 'Supported devices and orientation saved',
  },
];

export type ChecklistLine = {
  label: string;
  isMet: boolean;
  /** The tab that fixes the line. */
  tab: GameEditorTab;
  /** True when the server refused a publish for this line: it is highlighted. */
  wasRefused: boolean;
};

/**
 * The required lines, from what the publish check says is missing. `refused` holds the keys of the last
 * `422 GAME_NOT_READY`, so the lines it named stand out.
 */
export function checklistLines(
  missing: readonly PublishRequirementKey[],
  method: IntegrationMethod,
  refused: readonly PublishRequirementKey[] = [],
): ChecklistLine[] {
  return CHECKLIST.map((spec) => {
    const [first] = spec.keys;
    return {
      label: spec.label(method),
      isMet: !spec.keys.some((key) => missing.includes(key)),
      tab: first === undefined ? 'basic' : requirementTab(first, method),
      wasRefused: spec.keys.some((key) => refused.includes(key)),
    };
  });
}

/** True when the HTML shows some text once its tags are gone. */
function hasText(html: string): boolean {
  return html.replace(/<[^>]*>/g, '').trim() !== '';
}

export type RecommendedHint = { label: string; isMet: boolean; tab: GameEditorTab };

/**
 * The recommended lines, shown as hints that do not block publishing. With the game's SEO fields (read only
 * by an admin who may see them), a meta title and description of its own join them (P4-AD-02).
 */
export function recommendedHints(
  game: AdminGame,
  seo: Pick<AdminSeoMetadata, 'metaTitle' | 'metaDescription'> | null = null,
): RecommendedHint[] {
  const hints: RecommendedHint[] = [
    { label: 'How to play', isMet: hasText(game.howToPlayHtml), tab: 'content' },
    { label: 'Controls', isMet: game.controls.length > 0, tab: 'content' },
    {
      label: 'At least one screenshot',
      isMet: game.media.some((item) => item.role === 'SCREENSHOT'),
      tab: 'media',
    },
  ];
  if (seo !== null) {
    hints.push(
      { label: 'A meta title', isMet: seo.metaTitle !== null, tab: 'seo' },
      { label: 'A meta description', isMet: seo.metaDescription !== null, tab: 'seo' },
    );
  }
  return hints;
}

/** The status changes the tab offers, and the switch that is not a status. */
export type StatusAction =
  | 'publish'
  | 'schedule'
  | 'cancel-schedule'
  | 'submit-for-review'
  | 'unpublish'
  | 'archive'
  | 'disable'
  | 'enable';

/** The statuses each status change starts from: the API's table, so the tab never offers a refused one. */
const FROM: Readonly<Record<Exclude<StatusAction, 'disable' | 'enable'>, readonly GameStatus[]>> = {
  'submit-for-review': ['DRAFT'],
  publish: ['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'HIDDEN', 'ARCHIVED'],
  schedule: ['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'HIDDEN', 'ARCHIVED'],
  'cancel-schedule': ['SCHEDULED'],
  unpublish: ['PUBLISHED'],
  archive: ['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'HIDDEN'],
};

/** Send for review needs Edit games; the rest need Publish games. */
export function permissionOf(action: StatusAction): PermissionKey {
  return action === 'submit-for-review' ? 'games.edit' : 'games.publish';
}

/** The order the buttons appear in: going live first, then the way back, then the emergency switch. */
const ORDER: readonly StatusAction[] = [
  'publish',
  'schedule',
  'cancel-schedule',
  'submit-for-review',
  'unpublish',
  'archive',
  'disable',
  'enable',
];

/**
 * The actions the game's status allows that the admin may take. Nothing for a game in the bin. A disabled
 * game is offered Enable; Disable is offered to an enabled one in every status.
 */
export function offeredActions(
  game: Pick<AdminGame, 'status' | 'isDisabled' | 'deletedAt'>,
  can: (permission: PermissionKey) => boolean,
): StatusAction[] {
  if (game.deletedAt !== null) {
    return [];
  }
  return ORDER.filter((action) => {
    if (!can(permissionOf(action))) {
      return false;
    }
    if (action === 'disable') {
      return !game.isDisabled;
    }
    if (action === 'enable') {
      return game.isDisabled;
    }
    return FROM[action].includes(game.status);
  });
}

/** Publish and Schedule need every required line, and an enabled game. */
export function needsReadyGame(action: StatusAction): boolean {
  return action === 'publish' || action === 'schedule';
}

/** Why Publish and Schedule are off, or `null` when they can be used. */
export function goLiveBlockedReason(isReady: boolean, isDisabled: boolean): string | null {
  if (isDisabled) {
    return 'This game is disabled. Enable it before publishing it.';
  }
  if (!isReady) {
    return 'Complete every required line of the checklist first.';
  }
  return null;
}

/** The confirm text of each action that has no form of its own (game-management-flow.md Steps 7 and 12). */
export type ActionConfirm = {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'default' | 'danger';
};

export function actionConfirm(
  action: Exclude<StatusAction, 'schedule' | 'disable' | 'enable'>,
  title: string,
): ActionConfirm {
  switch (action) {
    case 'publish':
      return {
        title: `Publish '${title}'?`,
        description: 'It will be visible to everyone.',
        confirmLabel: 'Publish game',
        tone: 'default',
      };
    case 'cancel-schedule':
      return {
        title: `Cancel the scheduled publish of '${title}'?`,
        description: 'It goes back to draft and is not published at the chosen time.',
        confirmLabel: 'Cancel schedule',
        tone: 'default',
      };
    case 'submit-for-review':
      return {
        title: `Send '${title}' for review?`,
        description: 'Someone who can publish games will publish it later.',
        confirmLabel: 'Send for review',
        tone: 'default',
      };
    case 'unpublish':
      return {
        title: `Hide '${title}'?`,
        description:
          'It will disappear from the website right away. You can publish it again later.',
        confirmLabel: 'Hide game',
        tone: 'default',
      };
    case 'archive':
      return {
        title: `Archive '${title}'?`,
        description: 'It will be removed from the website. You can publish it again later.',
        confirmLabel: 'Archive game',
        tone: 'danger',
      };
  }
}

/** The button of each action. */
export const ACTION_LABELS: Readonly<Record<StatusAction, string>> = {
  publish: 'Publish',
  schedule: 'Schedule',
  'cancel-schedule': 'Cancel schedule',
  'submit-for-review': 'Send for review',
  unpublish: 'Hide',
  archive: 'Archive',
  disable: 'Disable',
  enable: 'Enable',
};

/** The toast once the action is done. */
export const ACTION_DONE: Readonly<Record<StatusAction, string>> = {
  publish: 'Game published',
  schedule: 'Publish scheduled',
  'cancel-schedule': 'Schedule cancelled',
  'submit-for-review': 'Sent for review',
  unpublish: 'Game hidden',
  archive: 'Game archived',
  disable: 'Game disabled',
  enable: 'Game enabled',
};

const WHEN = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
});

/** "12 December 2026 at 18:30 GMT+1": a time in the admin's own zone, with the zone. */
export function whenText(iso: string): string {
  return WHEN.format(new Date(iso));
}

/** Where the game stands, in one sentence under the status. */
export function statusLine(
  game: Pick<AdminGame, 'status' | 'publishedAt' | 'scheduledPublishAt'>,
): string {
  switch (game.status) {
    case 'DRAFT':
      return 'Draft: only admins can see it.';
    case 'IN_REVIEW':
      return 'In review: waiting for someone who can publish games.';
    case 'SCHEDULED':
      return game.scheduledPublishAt === null
        ? 'Scheduled.'
        : `Scheduled: it will be published on ${whenText(game.scheduledPublishAt)}.`;
    case 'PUBLISHED':
      return game.publishedAt === null
        ? 'Published: visible to everyone.'
        : `Published: visible to everyone. First published on ${whenText(game.publishedAt)}.`;
    case 'HIDDEN':
      return 'Hidden: not on the website. It can be published again.';
    case 'ARCHIVED':
      return 'Archived: retired and kept for history. It can be published again.';
  }
}
