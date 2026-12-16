/**
 * How every advertising write ends (P5-BE-12; kyp/backend/caching.md section 6): the change and its audit
 * entry share one transaction, and after the commit the cache invalidator makes the API's `ads` reads
 * stale and queues the website's `ads` tag. A provider change also changes the `adSources` of the public
 * settings (the website's content security policy), so it refreshes `settings` and drops the cached public
 * settings too. A change that rolls back refreshes nothing.
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import { cacheTags, type CacheTag } from '@zappyo/validation';

import type { AuditAction, AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { RequestContext } from '../../common/http/request-context.js';
import { PUBLIC_SETTINGS_CACHE } from '../settings/index.js';

/** `inventory`: placements, units and campaigns. `provider`: a provider's switch or ids. */
export type AdsChangeKind = 'inventory' | 'provider';

/** The website tags an ad change refreshes. */
export function tagsForAdsChange(kind: AdsChangeKind): CacheTag[] {
  return kind === 'provider' ? [cacheTags.ads(), cacheTags.settings()] : [cacheTags.ads()];
}

export interface AdsAuditEntry {
  action: AuditAction;
  entityType: 'ad_provider' | 'ad_placement' | 'ad_unit' | 'ad_campaign';
  entityId: string;
  summary: string;
  details: Record<string, unknown>;
}

export interface AdsChanges {
  /** Runs `work` in a transaction; after the commit, refreshes what the change makes stale. */
  run<Result>(
    kind: AdsChangeKind,
    context: RequestContext,
    work: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result>;
  /** Writes the change's audit entry in its transaction. */
  record(
    transaction: Transaction,
    actor: AdminSessionContext,
    entry: AdsAuditEntry,
    context: RequestContext,
  ): Promise<void>;
}

export interface AdsChangesDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  cache: Pick<Cache, 'invalidate'>;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
}

export function createAdsChanges({
  database,
  audit,
  cache,
  cacheInvalidator,
}: AdsChangesDependencies): AdsChanges {
  return {
    async run(kind, context, work) {
      const result = await runInTransaction(database, work);
      if (kind === 'provider') {
        // The public settings are cached by name, not in a read group (settings.service.ts).
        await cache.invalidate([PUBLIC_SETTINGS_CACHE]);
      }
      await cacheInvalidator.invalidate(tagsForAdsChange(kind), context);
      return result;
    },

    async record(transaction, actor, entry, context) {
      await audit.record({ adminUserId: actor.adminUserId, ...entry, context }, transaction);
    },
  };
}
