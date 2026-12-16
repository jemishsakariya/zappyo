/**
 * The ad switches and rules kept in settings (P5-BE-06, P5-BE-08; decision 0027 point 9): the emergency
 * switch, test mode, frequency limits, pre-game and mid-game breaks and `ads.txt` (the `ads` group), and
 * the consent rules (the `consent` group), each through its own `/v1/admin/ads/...` route with
 * `ads.view` / `ads.manage`, as decision 0026 does for SEO.
 *
 * Every save goes through the settings engine (`saveGroup`), so the generic `/v1/admin/settings/ads` keeps
 * reading the same values and the same rules apply: the `updatedAt` loaded (`409 STALE_UPDATE`), the audit
 * entry (here with its own action), the refresh of the public settings and of the `settings` and `ads` tags
 * (`tagsForSettingsChange`). Each route saves only its own fields; the others keep their stored values.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  AD_PROVIDER_NAMES,
  AD_PROVIDER_NEEDS_APPROVAL,
  AdsSettingsSchema,
  ConsentSettingsSchema,
  googleAdsTxtLine,
  type AdminAdsSettings,
  type AdminAdsTxt,
  type AdminConsentSettings,
  type AdsOverview,
  type AdsSettings,
  type AdsStatus,
  type AdsSwitchBody,
  type SaveAdsSettingsBody,
  type SaveAdsTxtBody,
  type SaveConsentSettingsBody,
  type SettingsGroup,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { AppError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { SettingsAuditEntry, SettingsService } from '../settings/index.js';
import type { AdsRepository } from './ads.repository.js';
import { publisherIdOf, storedPublicConfigOf } from './ads.rules.js';

export interface AdsSettingsService {
  /** The `ads` group's values, as stored. */
  readAds(): Promise<AdsSettings>;
  status(): Promise<AdsStatus>;
  overview(): Promise<AdsOverview>;
  setSwitch(
    actor: AdminSessionContext,
    body: AdsSwitchBody,
    context: RequestContext,
  ): Promise<AdsStatus>;
  getSettings(): Promise<AdminAdsSettings>;
  saveSettings(
    actor: AdminSessionContext,
    body: SaveAdsSettingsBody,
    context: RequestContext,
  ): Promise<AdminAdsSettings>;
  getConsent(): Promise<AdminConsentSettings>;
  saveConsent(
    actor: AdminSessionContext,
    body: SaveConsentSettingsBody,
    context: RequestContext,
  ): Promise<AdminConsentSettings>;
  getAdsTxt(): Promise<AdminAdsTxt>;
  saveAdsTxt(
    actor: AdminSessionContext,
    body: SaveAdsTxtBody,
    context: RequestContext,
  ): Promise<AdminAdsTxt>;
}

export interface AdsSettingsServiceDependencies {
  database: DatabaseClient;
  repository: AdsRepository;
  settings: Pick<SettingsService, 'getGroup' | 'saveGroup'>;
  clock: Clock;
}

/** How often the switch tries again when another save landed between its read and its write. */
const SWITCH_ATTEMPTS = 3;

function adsOf(group: SettingsGroup): AdsSettings {
  return AdsSettingsSchema.parse(group.values);
}

function statusOf(ads: AdsSettings): AdsStatus {
  return { adsEnabled: ads.adsEnabled, testMode: ads.testMode, offReason: ads.offReason };
}

function adminSettingsOf(group: SettingsGroup): AdminAdsSettings {
  const ads = adsOf(group);
  return {
    testMode: ads.testMode,
    interstitialMinSeconds: ads.interstitialMinSeconds,
    interstitialMaxPerSession: ads.interstitialMaxPerSession,
    preGameAdsEnabled: ads.preGameAdsEnabled,
    midGameAdsEnabled: ads.midGameAdsEnabled,
    updatedAt: group.updatedAt,
  };
}

function adminConsentOf(group: SettingsGroup): AdminConsentSettings {
  return { ...ConsentSettingsSchema.parse(group.values), updatedAt: group.updatedAt };
}

/** Which of `fields` differ between two value sets: the audit entry names what a route changed. */
function changedFields(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): string[] {
  return Object.keys(after).filter(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  );
}

export function createAdsSettingsService({
  database,
  repository,
  settings,
  clock,
}: AdsSettingsServiceDependencies): AdsSettingsService {
  async function saveAds(
    actor: AdminSessionContext,
    current: SettingsGroup,
    change: Partial<AdsSettings>,
    updatedAt: string | null,
    context: RequestContext,
    auditAs: SettingsAuditEntry,
  ): Promise<SettingsGroup> {
    const before = adsOf(current);
    const values = { ...before, ...change };
    return settings.saveGroup(actor, 'ads', { values, updatedAt }, context, {
      ...auditAs,
      details: { changed: changedFields(before, values), ...auditAs.details },
    });
  }

  /** The `ads.txt` lines Google asks for, from each Google provider with a publisher id. */
  async function suggestedLines(): Promise<string[]> {
    const providers = await repository.listProviders(database);
    const lines = providers.flatMap((provider) => {
      if (provider.key === 'internal_promo') {
        return [];
      }
      const publisherId = publisherIdOf(storedPublicConfigOf(provider.key, provider.publicConfig));
      return publisherId === null ? [] : [googleAdsTxtLine(publisherId)];
    });
    return [...new Set(lines)];
  }

  async function presentAdsTxt(group: SettingsGroup): Promise<AdminAdsTxt> {
    return {
      content: adsOf(group).adsTxt,
      suggestedLines: await suggestedLines(),
      updatedAt: group.updatedAt,
    };
  }

  return {
    async readAds() {
      return adsOf(await settings.getGroup('ads'));
    },

    async status() {
      return statusOf(adsOf(await settings.getGroup('ads')));
    },

    async overview() {
      const now = clock.now();
      const [ads, consent, overview] = await Promise.all([
        settings.getGroup('ads'),
        settings.getGroup('consent'),
        runInTransaction(database, async (transaction) => ({
          providers: await repository.listProviders(transaction),
          placements: await repository.listPlacements(transaction),
          running: await repository.countCampaigns(transaction, 'RUNNING', now),
        })),
      ]);
      return {
        status: statusOf(adsOf(ads)),
        providers: overview.providers.map((provider) => ({
          key: provider.key,
          name: AD_PROVIDER_NAMES[provider.key],
          isEnabled: provider.isEnabled,
          needsApproval: AD_PROVIDER_NEEDS_APPROVAL[provider.key],
          connectionStatus: provider.connectionStatus,
        })),
        placements: {
          total: overview.placements.length,
          enabled: overview.placements.filter((placement) => placement.isEnabled).length,
        },
        runningCampaigns: overview.running,
        consentTool: ConsentSettingsSchema.parse(consent.values).tool,
      };
    },

    async setSwitch(actor, { adsEnabled, reason }, context) {
      // The emergency switch carries no `updatedAt`: it must work whatever the form loaded. Another save
      // between the read and the write is retried with the new values.
      for (let attempt = 1; ; attempt += 1) {
        const current = await settings.getGroup('ads');
        try {
          const saved = await saveAds(
            actor,
            current,
            { adsEnabled, offReason: adsEnabled ? '' : reason },
            current.updatedAt,
            context,
            {
              action: adsEnabled ? 'ads.switched_on' : 'ads.switched_off',
              summary: adsEnabled ? 'Switched ads on' : 'Switched every ad off',
              details: { reason },
            },
          );
          return statusOf(adsOf(saved));
        } catch (error) {
          const isStale = error instanceof AppError && error.code === 'STALE_UPDATE';
          if (!isStale || attempt >= SWITCH_ATTEMPTS) {
            throw error;
          }
        }
      }
    },

    async getSettings() {
      return adminSettingsOf(await settings.getGroup('ads'));
    },

    async saveSettings(actor, { updatedAt, ...change }, context) {
      const current = await settings.getGroup('ads');
      const saved = await saveAds(actor, current, change, updatedAt, context, {
        action: 'ads.settings_updated',
        summary: 'Saved the ad settings',
      });
      return adminSettingsOf(saved);
    },

    async getConsent() {
      return adminConsentOf(await settings.getGroup('consent'));
    },

    async saveConsent(actor, { updatedAt, ...values }, context) {
      const before = ConsentSettingsSchema.parse((await settings.getGroup('consent')).values);
      const saved = await settings.saveGroup(actor, 'consent', { values, updatedAt }, context, {
        action: 'ads.consent_updated',
        summary: 'Saved the consent settings',
        details: { changed: changedFields(before, values) },
      });
      return adminConsentOf(saved);
    },

    async getAdsTxt() {
      return presentAdsTxt(await settings.getGroup('ads'));
    },

    async saveAdsTxt(actor, { content, updatedAt }, context) {
      const current = await settings.getGroup('ads');
      const saved = await saveAds(actor, current, { adsTxt: content }, updatedAt, context, {
        action: 'ads.txt_updated',
        summary: 'Saved ads.txt',
      });
      return presentAdsTxt(saved);
    },
  };
}
