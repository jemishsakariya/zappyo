/**
 * Ad placements (P5-BE-03; decision 0027 points 3 and 4): the named spots of the website's pages.
 *
 * Rules:
 * - The six system placements are seeded and never deleted (`422 SYSTEM_PLACEMENT`): an admin switches them
 *   off. Their page types may only narrow their own list (`SYSTEM_AD_PLACEMENTS`).
 * - A placement an admin adds is for the homepage only (`CUSTOM_PLACEMENT_PAGE_TYPES`), drawn by an
 *   `AD_SLOT` section with its key. An `AD_SLOT` key with no placement draws nothing, as the website's
 *   `placementOf` already does; the homepage form does not check the key against this list.
 * - The key is unique (`409 ALREADY_EXISTS`) and never changes. What fills a placement must serve display
 *   ads (`adsense_display` or `internal_promo`).
 * - An edit sends the `updatedAt` it loaded (`409 STALE_UPDATE` otherwise). Every change is audited and
 *   refreshes the ad configuration (`ads`).
 */
import { isUniqueConstraintError, type DatabaseClient, type Transaction } from '@zappyo/database';
import {
  CUSTOM_PLACEMENT_PAGE_TYPES,
  campaignStatusAt,
  type AdminAdPlacement,
  type AdPageType,
  type CreateAdPlacementBody,
  type UpdateAdPlacementBody,
  type ValidationIssue,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdsChanges } from './ads.changes.js';
import type { AdPlacementRow, AdsRepository, PlacementValues } from './ads.repository.js';
import { allowedPageTypesOf, canFillPlacement, pageTypesNotAllowed } from './ads.rules.js';

export interface AdPlacementsService {
  /** Every placement in the website's order: a short list, not paginated. */
  list(): Promise<AdminAdPlacement[]>;
  create(
    actor: AdminSessionContext,
    body: CreateAdPlacementBody,
    context: RequestContext,
  ): Promise<AdminAdPlacement>;
  update(
    actor: AdminSessionContext,
    placementId: string,
    body: UpdateAdPlacementBody,
    context: RequestContext,
  ): Promise<AdminAdPlacement>;
  remove(actor: AdminSessionContext, placementId: string, context: RequestContext): Promise<void>;
}

export interface AdPlacementsServiceDependencies {
  database: DatabaseClient;
  repository: AdsRepository;
  changes: AdsChanges;
  clock: Clock;
}

const NOT_FOUND_MESSAGE = 'This ad placement does not exist.';

function invalid(issues: ValidationIssue[]): ValidationError {
  return new ValidationError('VALIDATION_ERROR', 'Some placement fields are not valid.', issues);
}

function valuesOf(row: AdPlacementRow): PlacementValues {
  return {
    name: row.name,
    description: row.description,
    pageTypes: row.pageTypes,
    devices: row.devices,
    desktopWidth: row.desktopWidth,
    desktopHeight: row.desktopHeight,
    phoneWidth: row.phoneWidth,
    phoneHeight: row.phoneHeight,
    filledBy: row.filledBy,
    isEnabled: row.isEnabled,
    sortOrder: row.sortOrder,
  };
}

function checkFiller(filledBy: PlacementValues['filledBy']): void {
  if (filledBy !== null && !canFillPlacement(filledBy)) {
    throw invalid([{ path: 'filledBy', message: 'This provider does not serve display ads.' }]);
  }
}

function checkPageTypes(row: AdPlacementRow, pageTypes: readonly AdPageType[]): void {
  if (pageTypesNotAllowed(row.key, row.isSystem, pageTypes).length > 0) {
    const allowed = allowedPageTypesOf(row.key, row.isSystem).join(', ');
    throw invalid([
      {
        path: 'pageTypes',
        message: `This placement can show only on these page types: ${allowed}.`,
      },
    ]);
  }
}

export function createAdPlacementsService({
  database,
  repository,
  changes,
  clock,
}: AdPlacementsServiceDependencies): AdPlacementsService {
  function present(row: AdPlacementRow, now: Date): AdminAdPlacement {
    return {
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      isSystem: row.isSystem,
      pageTypes: row.pageTypes,
      allowedPageTypes: [...allowedPageTypesOf(row.key, row.isSystem)],
      devices: row.devices,
      sizes: {
        desktop: { width: row.desktopWidth, height: row.desktopHeight },
        phone: { width: row.phoneWidth, height: row.phoneHeight },
      },
      filledBy: row.filledBy,
      isEnabled: row.isEnabled,
      sortOrder: row.sortOrder,
      unit:
        row.unit === null
          ? null
          : {
              id: row.unit.id,
              name: row.unit.name,
              providerUnitId: row.unit.providerUnitId,
              isEnabled: row.unit.isEnabled,
            },
      runningCampaigns: row.campaigns.filter(
        ({ campaign }) => campaignStatusAt(campaign, now) === 'RUNNING',
      ).length,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async function load(client: DatabaseClient | Transaction, placementId: string) {
    const row = await repository.findPlacement(client, placementId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  return {
    async list() {
      const now = clock.now();
      return (await repository.listPlacements(database)).map((row) => present(row, now));
    },

    async create(actor, body, context) {
      checkFiller(body.filledBy);
      const placementId = await changes.run('inventory', context, async (transaction) => {
        const values = {
          key: body.key,
          name: body.name,
          description: body.description,
          pageTypes: [...CUSTOM_PLACEMENT_PAGE_TYPES],
          devices: body.devices,
          desktopWidth: body.sizes.desktop.width,
          desktopHeight: body.sizes.desktop.height,
          phoneWidth: body.sizes.phone.width,
          phoneHeight: body.sizes.phone.height,
          filledBy: body.filledBy,
          isEnabled: body.isEnabled,
          sortOrder: await repository.nextPlacementSortOrder(transaction),
        };
        let id: string;
        try {
          id = await repository.createPlacement(transaction, values);
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            throw new ConflictError('ALREADY_EXISTS', 'Another placement already uses this key.');
          }
          throw error;
        }
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.placement_created',
            entityType: 'ad_placement',
            entityId: id,
            summary: `Created the ad placement ${body.key}`,
            details: { after: values },
          },
          context,
        );
        return id;
      });
      return present(await load(database, placementId), clock.now());
    },

    async update(actor, placementId, body, context) {
      await changes.run('inventory', context, async (transaction) => {
        const row = await load(transaction, placementId);
        if (row.updatedAt.toISOString() !== body.updatedAt) {
          throw new ConflictError(
            'STALE_UPDATE',
            'Someone else changed this placement. Reload and try again.',
          );
        }
        const before = valuesOf(row);
        const after: PlacementValues = {
          name: body.name ?? before.name,
          description: body.description ?? before.description,
          pageTypes: body.pageTypes ?? before.pageTypes,
          devices: body.devices ?? before.devices,
          desktopWidth: body.sizes?.desktop.width ?? before.desktopWidth,
          desktopHeight: body.sizes?.desktop.height ?? before.desktopHeight,
          phoneWidth: body.sizes?.phone.width ?? before.phoneWidth,
          phoneHeight: body.sizes?.phone.height ?? before.phoneHeight,
          filledBy: body.filledBy === undefined ? before.filledBy : body.filledBy,
          isEnabled: body.isEnabled ?? before.isEnabled,
          sortOrder: body.sortOrder ?? before.sortOrder,
        };
        checkPageTypes(row, after.pageTypes);
        checkFiller(after.filledBy);
        if (
          !(await repository.updatePlacement(
            transaction,
            row.id,
            after,
            row.updatedAt,
            clock.now(),
          ))
        ) {
          throw new ConflictError(
            'STALE_UPDATE',
            'Someone else changed this placement. Reload and try again.',
          );
        }
        let summary = `Changed the ad placement ${row.key}`;
        if (after.isEnabled !== before.isEnabled) {
          summary = `Switched the ad placement ${row.key} ${after.isEnabled ? 'on' : 'off'}`;
        }
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.placement_updated',
            entityType: 'ad_placement',
            entityId: row.id,
            summary,
            details: { key: row.key, before, after },
          },
          context,
        );
      });
      return present(await load(database, placementId), clock.now());
    },

    async remove(actor, placementId, context) {
      await changes.run('inventory', context, async (transaction) => {
        const row = await load(transaction, placementId);
        if (row.isSystem) {
          throw new BusinessRuleError(
            'SYSTEM_PLACEMENT',
            'The website draws this placement by name: switch it off instead of deleting it.',
          );
        }
        await repository.deletePlacement(transaction, row.id);
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.placement_deleted',
            entityType: 'ad_placement',
            entityId: row.id,
            summary: `Deleted the ad placement ${row.key}`,
            details: { key: row.key, before: valuesOf(row) },
          },
          context,
        );
      });
    },
  };
}
