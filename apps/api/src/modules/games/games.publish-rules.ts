/**
 * The publication rules of a game, pure and tested on their own (games.publish-rules.test.ts): which
 * status changes are allowed, and what a game still needs before it can be published
 * (kyp/backend/game-pipeline.md section 11, "Publish requirements"). The service applies them to the
 * publish button and to the scheduled publish alike.
 */
import {
  PUBLISH_REQUIREMENT_KEYS,
  type ExternalCheckStatus,
  type GameStatus,
  type IntegrationMethod,
  type PublishRequirementKey,
} from '@zappyo/validation';

/** The status changes an admin can ask for. Emergency disable is a separate switch, not a status. */
export const PUBLICATION_ACTIONS = [
  'submitForReview',
  'publish',
  'schedule',
  'cancelSchedule',
  'unpublish',
  'archive',
] as const;
export type PublicationAction = (typeof PUBLICATION_ACTIONS)[number];

interface Transition {
  readonly from: readonly GameStatus[];
  readonly to: GameStatus;
}

/**
 * The status transition table. An archived game can be published or scheduled again: archive retires a
 * game without losing it, and this is the way back. Scheduling a scheduled game moves its time.
 */
const TRANSITIONS: { readonly [Action in PublicationAction]: Transition } = {
  submitForReview: { from: ['DRAFT'], to: 'IN_REVIEW' },
  publish: { from: ['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'HIDDEN', 'ARCHIVED'], to: 'PUBLISHED' },
  schedule: { from: ['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'HIDDEN', 'ARCHIVED'], to: 'SCHEDULED' },
  cancelSchedule: { from: ['SCHEDULED'], to: 'DRAFT' },
  unpublish: { from: ['PUBLISHED'], to: 'HIDDEN' },
  archive: { from: ['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'HIDDEN'], to: 'ARCHIVED' },
};

/** The status `action` leads to from `status`, or `null` when the table does not allow it. */
export function nextStatus(action: PublicationAction, status: GameStatus): GameStatus | null {
  const transition = TRANSITIONS[action];
  return transition.from.includes(status) ? transition.to : null;
}

/** Whether a move from `from` to `to` changes what the public catalogue counts. */
export function changesPublishedState(from: GameStatus, to: GameStatus): boolean {
  return (from === 'PUBLISHED') !== (to === 'PUBLISHED');
}

/** The facts about a game the publish requirements look at. */
export interface PublishFacts {
  title: string;
  slug: string;
  shortDescription: string;
  longDescriptionHtml: string;
  primaryCategoryId: string | null;
  categoryIds: readonly string[];
  licenseInfo: string;
  isLicenseConfirmed: boolean;
  /** The media roles that hold an asset ready to show. */
  readyMediaRoles: readonly string[];
  integrationMethod: IntegrationMethod;
  /** The active build, if any. */
  activeBuild: { isReady: boolean; hasFiles: boolean } | null;
  externalUrl: string | null;
  externalCheckStatus: ExternalCheckStatus | null;
  supportedDevices: readonly string[];
  /** Whether the Game configuration (orientation and the rest) has been saved at least once. */
  hasRuntimeConfig: boolean;
}

/** Whether sanitised HTML shows any text once its tags and non-breaking spaces are gone. */
export function hasVisibleText(html: string): boolean {
  return (
    html
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
      .trim() !== ''
  );
}

function isFilled(value: string): boolean {
  return value.trim() !== '';
}

function hasPlayableSource(facts: PublishFacts): boolean {
  if (facts.integrationMethod === 'EXTERNAL_URL') {
    return facts.externalUrl !== null && facts.externalCheckStatus === 'VALID';
  }
  return facts.activeBuild !== null && facts.activeBuild.isReady && facts.activeBuild.hasFiles;
}

const REQUIREMENTS: {
  readonly [Key in PublishRequirementKey]: (facts: PublishFacts) => boolean;
} = {
  title: (facts) => isFilled(facts.title),
  slug: (facts) => isFilled(facts.slug),
  shortDescription: (facts) => isFilled(facts.shortDescription),
  longDescription: (facts) => hasVisibleText(facts.longDescriptionHtml),
  primaryCategory: (facts) =>
    facts.primaryCategoryId !== null && facts.categoryIds.includes(facts.primaryCategoryId),
  licenseInfo: (facts) => isFilled(facts.licenseInfo),
  licenseConfirmed: (facts) => facts.isLicenseConfirmed,
  icon: (facts) => facts.readyMediaRoles.includes('ICON'),
  thumbnail: (facts) => facts.readyMediaRoles.includes('THUMBNAIL'),
  activeBuild: hasPlayableSource,
  supportedDevices: (facts) => facts.supportedDevices.length > 0,
  // The orientation has a default (`ANY`), so "set" means an admin saved the Game configuration.
  orientation: (facts) => facts.hasRuntimeConfig,
};

/** The requirements the game does not meet yet, in checklist order. Empty: it can be published. */
export function findMissingPublishRequirements(facts: PublishFacts): PublishRequirementKey[] {
  return PUBLISH_REQUIREMENT_KEYS.filter((key) => !REQUIREMENTS[key](facts));
}
