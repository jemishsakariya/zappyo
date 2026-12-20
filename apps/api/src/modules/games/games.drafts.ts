/**
 * Draft games made from an approved developer submission (P6-BE-11, decision 0028 sections 2 and 5). The
 * submissions module calls this inside its own transaction, so the game, its build, its media and the
 * submission's move to `CONVERTED_TO_DRAFT` commit together.
 *
 * Rules:
 * - The game is always a `DRAFT`: nothing here publishes, and the Phase 2 publish rules apply to it as to
 *   any other game.
 * - The slug comes from the title; when it is taken, `-2`, `-3`… are tried. The game key is new and never
 *   equal to a game key or a submission's preview key.
 * - The runtime configuration is the preview's (what the scan suggested, from the site's player defaults)
 *   with only the `LIFECYCLE` capability; without a preview (an external game) it is the player defaults
 *   (settings group `games`, P7-BE-10). Ads are on unless the developer declared ads or SDKs of their own.
 */
import type { Transaction } from '@zappyo/database';
import { createSlug } from '@zappyo/utilities';
import {
  publicPaths,
  type GameMediaRole,
  type GameType,
  type IntegrationMethod,
  type RuntimeConfig,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import { ConflictError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import { releasePath } from '../seo/index.js';
import type { GamesRepository, RuntimeConfigFields } from './games.repository.js';
import { DEFAULT_GAME_KEY_PREFIX, draftSlugCandidates, generateGameKey } from './games.rules.js';

const SLUG_ATTEMPTS = 20;
const GAME_KEY_ATTEMPTS = 10;

export interface SubmissionDraft {
  title: string;
  integrationMethod: IntegrationMethod;
  gameType: GameType | null;
  externalUrl: string | null;
  shortDescription: string;
  developerId: string;
  developerName: string;
  developerWebsite: string | null;
  licenseInfo: string;
  supportedDevices: string[];
  isAdsEnabled: boolean;
  sourceSubmissionId: string;
  /** What the submission's preview played with; `null` for the defaults. */
  runtimeConfig: RuntimeConfig | null;
  media: Array<{ role: GameMediaRole; mediaAssetId: string; sortOrder: number }>;
}

export interface DraftGames {
  /** Creates the draft game in the caller's transaction and writes `games.created` to the audit log. */
  createFromSubmission(
    transaction: Transaction,
    draft: SubmissionDraft,
    actor: { adminUserId: string },
    context: RequestContext,
  ): Promise<{ id: string; gameKey: string; slug: string }>;
}

export function createDraftGames({
  repository,
  audit,
  isKeyTaken,
  readRuntimeDefaults,
  gameKeyPrefix = DEFAULT_GAME_KEY_PREFIX,
}: {
  repository: GamesRepository;
  audit: AuditLog;
  /** The runtime configuration of a game without its own (the `games.playerDefaults` setting). */
  readRuntimeDefaults: () => Promise<RuntimeConfig>;
  /** True when a game key or a submission preview key is already this value. */
  isKeyTaken: (transaction: Transaction, key: string) => Promise<boolean>;
  /** The first letter of new game keys (`GAME_KEY_PREFIX`; `g` when left out, decision 0039). */
  gameKeyPrefix?: string;
}): DraftGames {
  async function freeSlug(transaction: Transaction, title: string): Promise<string> {
    const base = createSlug(title) === '' ? 'game' : createSlug(title);
    for (const candidate of draftSlugCandidates(base, SLUG_ATTEMPTS)) {
      if (!(await repository.isSlugTaken(transaction, candidate))) {
        return candidate;
      }
    }
    throw new ConflictError('SLUG_TAKEN', 'Too many games already have this title.');
  }

  async function freeGameKey(transaction: Transaction): Promise<string> {
    for (let attempt = 0; attempt < GAME_KEY_ATTEMPTS; attempt += 1) {
      const key = generateGameKey(gameKeyPrefix);
      if (!(await isKeyTaken(transaction, key))) {
        return key;
      }
    }
    throw new Error('No free game key was found.');
  }

  function runtimeFieldsOf(config: RuntimeConfig): RuntimeConfigFields {
    const { updatedAt: _updatedAt, ...values } = config;
    return {
      ...values,
      iframePermissions: [...values.iframePermissions],
      sandboxFlags: [...values.sandboxFlags],
      networkAllowlist: [...values.networkAllowlist],
      extraHeaders: {
        imageSources: [...values.extraHeaders.imageSources],
        mediaSources: [...values.extraHeaders.mediaSources],
        fontSources: [...values.extraHeaders.fontSources],
      },
      runtimeParameters: { ...values.runtimeParameters },
      // Only LIFECYCLE: an editor switches the ads capabilities on after checking the game calls the SDK.
      sdkCapabilities: ['LIFECYCLE'],
    };
  }

  return {
    async createFromSubmission(transaction, draft, actor, context) {
      const slug = await freeSlug(transaction, draft.title);
      await releasePath(transaction, publicPaths.game(slug));
      await repository.lockOrder(transaction);
      const sortOrder = await repository.unplacedSortOrder(transaction);
      const gameKey = await freeGameKey(transaction);
      const { id } = await repository.create(transaction, {
        gameKey,
        sortOrder,
        title: draft.title,
        slug,
        integrationMethod: draft.integrationMethod,
        shortDescription: draft.shortDescription,
        longDescriptionHtml: '',
        howToPlayHtml: '',
        featuresHtml: '',
        tipsHtml: '',
        additionalContentHtml: '',
        controls: [],
        gameType: draft.gameType,
        primaryCategoryId: null,
        developerName: draft.developerName,
        developerWebsite: draft.developerWebsite,
        publisher: '',
        language: 'en',
        ageClassification: 'ALL_AGES',
        licenseInfo: draft.licenseInfo,
        isLicenseConfirmed: false,
        isFeatured: false,
        isAdsEnabled: draft.isAdsEnabled,
        supportedDevices: draft.supportedDevices,
        releasedAt: null,
        externalUrl: draft.externalUrl,
        contentUpdatedAt: null,
        developerId: draft.developerId,
        sourceSubmissionId: draft.sourceSubmissionId,
      });
      await repository.createRuntimeConfig(
        transaction,
        id,
        runtimeFieldsOf(draft.runtimeConfig ?? (await readRuntimeDefaults())),
      );
      if (draft.media.length > 0) {
        await repository.replaceMedia(transaction, id, draft.media);
      }
      await audit.record(
        {
          adminUserId: actor.adminUserId,
          action: 'games.created',
          entityType: 'game',
          entityId: id,
          summary: `Created game ${draft.title} from a developer submission`,
          details: {
            after: { title: draft.title, slug, gameKey, status: 'DRAFT' },
            sourceSubmissionId: draft.sourceSubmissionId,
          },
          context,
        },
        transaction,
      );
      return { id, gameKey, slug };
    },
  };
}
