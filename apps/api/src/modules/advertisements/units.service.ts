/**
 * Ad units (P5-BE-04; decision 0027 point 2): a provider's own unit, linked to a placement (display) or
 * standing for an in-game format (interstitial, rewarded).
 *
 * Rules (`unitProblemOf`):
 * - Internal promotions have no units (they show campaigns); a provider only gets the formats it serves.
 * - An AdSense unit needs its 10-digit unit id; an H5 Games Ads unit has none.
 * - Only a display unit links to a placement, and a placement has at most one unit
 *   (`409 PLACEMENT_HAS_UNIT`). The provider and format of a unit never change: create another one.
 * - An edit sends the `updatedAt` it loaded (`409 STALE_UPDATE` otherwise). Every change is audited and
 *   refreshes the ad configuration (`ads`).
 */
import { isUniqueConstraintError, type DatabaseClient, type Transaction } from '@zappyo/database';
import type {
  AdminAdUnit,
  AdFormat,
  AdProviderKey,
  CreateAdUnitBody,
  UpdateAdUnitBody,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdsChanges } from './ads.changes.js';
import type { AdsRepository, AdUnitRow, UnitValues } from './ads.repository.js';
import { unitProblemOf } from './ads.rules.js';

export interface AdUnitsService {
  /** Every unit, by provider and format: a short list, not paginated. */
  list(): Promise<AdminAdUnit[]>;
  create(
    actor: AdminSessionContext,
    body: CreateAdUnitBody,
    context: RequestContext,
  ): Promise<AdminAdUnit>;
  update(
    actor: AdminSessionContext,
    unitId: string,
    body: UpdateAdUnitBody,
    context: RequestContext,
  ): Promise<AdminAdUnit>;
  remove(actor: AdminSessionContext, unitId: string, context: RequestContext): Promise<void>;
}

export interface AdUnitsServiceDependencies {
  database: DatabaseClient;
  repository: AdsRepository;
  changes: AdsChanges;
  clock: Clock;
}

const NOT_FOUND_MESSAGE = 'This ad unit does not exist.';

function present(row: AdUnitRow): AdminAdUnit {
  return {
    id: row.id,
    provider: row.provider.key,
    format: row.format,
    name: row.name,
    providerUnitId: row.providerUnitId,
    placement: row.placement,
    isEnabled: row.isEnabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function placementTaken(): ConflictError {
  return new ConflictError(
    'PLACEMENT_HAS_UNIT',
    'Another ad unit already fills this placement. Unlink it first.',
  );
}

export function createAdUnitsService({
  database,
  repository,
  changes,
  clock,
}: AdUnitsServiceDependencies): AdUnitsService {
  async function load(client: DatabaseClient | Transaction, unitId: string): Promise<AdUnitRow> {
    const row = await repository.findUnit(client, unitId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  /** Refuses a unit its provider cannot have, and a placement that does not exist or is taken. */
  async function check(
    transaction: Transaction,
    unit: { provider: AdProviderKey; format: AdFormat; unitId: string | null } & UnitValues,
  ): Promise<void> {
    const problem = unitProblemOf({
      provider: unit.provider,
      format: unit.format,
      providerUnitId: unit.providerUnitId,
      hasPlacement: unit.placementId !== null,
    });
    if (problem !== null) {
      throw new ValidationError('VALIDATION_ERROR', problem.message, [problem]);
    }
    if (unit.placementId === null) {
      return;
    }
    const found = await repository.existingPlacementIds(transaction, [unit.placementId]);
    if (found.length === 0) {
      throw new ValidationError('VALIDATION_ERROR', 'The chosen placement does not exist.', [
        { path: 'placementId', message: 'The chosen placement does not exist.' },
      ]);
    }
    const linked = await repository.unitOfPlacement(transaction, unit.placementId);
    if (linked !== null && linked.id !== unit.unitId) {
      throw placementTaken();
    }
  }

  /** Runs a write; the unique placement link turns a race into `409 PLACEMENT_HAS_UNIT`. */
  async function withPlacementCheck<Result>(write: () => Promise<Result>): Promise<Result> {
    try {
      return await write();
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw placementTaken();
      }
      throw error;
    }
  }

  return {
    async list() {
      return (await repository.listUnits(database)).map(present);
    },

    async create(actor, body, context) {
      const unitId = await changes.run('inventory', context, async (transaction) => {
        const values: UnitValues = {
          name: body.name,
          providerUnitId: body.providerUnitId,
          placementId: body.placementId,
          isEnabled: body.isEnabled,
        };
        await check(transaction, {
          ...values,
          provider: body.provider,
          format: body.format,
          unitId: null,
        });
        const providerId = await repository.providerIdOf(transaction, body.provider);
        const id = await withPlacementCheck(async () =>
          repository.createUnit(transaction, { ...values, providerId, format: body.format }),
        );
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.unit_created',
            entityType: 'ad_unit',
            entityId: id,
            summary: `Created the ad unit ${body.name}`,
            details: { provider: body.provider, format: body.format, after: values },
          },
          context,
        );
        return id;
      });
      return present(await load(database, unitId));
    },

    async update(actor, unitId, body, context) {
      await changes.run('inventory', context, async (transaction) => {
        const row = await load(transaction, unitId);
        const stale = new ConflictError(
          'STALE_UPDATE',
          'Someone else changed this ad unit. Reload and try again.',
        );
        if (row.updatedAt.toISOString() !== body.updatedAt) {
          throw stale;
        }
        const before: UnitValues = {
          name: row.name,
          providerUnitId: row.providerUnitId,
          placementId: row.placement?.id ?? null,
          isEnabled: row.isEnabled,
        };
        const after: UnitValues = {
          name: body.name ?? before.name,
          providerUnitId: body.providerUnitId ?? before.providerUnitId,
          placementId: body.placementId === undefined ? before.placementId : body.placementId,
          isEnabled: body.isEnabled ?? before.isEnabled,
        };
        await check(transaction, {
          ...after,
          provider: row.provider.key,
          format: row.format,
          unitId: row.id,
        });
        const updated = await withPlacementCheck(async () =>
          repository.updateUnit(transaction, row.id, after, row.updatedAt, clock.now()),
        );
        if (!updated) {
          throw stale;
        }
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.unit_updated',
            entityType: 'ad_unit',
            entityId: row.id,
            summary: `Changed the ad unit ${after.name}`,
            details: { provider: row.provider.key, format: row.format, before, after },
          },
          context,
        );
      });
      return present(await load(database, unitId));
    },

    async remove(actor, unitId, context) {
      await changes.run('inventory', context, async (transaction) => {
        const row = await load(transaction, unitId);
        await repository.deleteUnit(transaction, row.id);
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.unit_deleted',
            entityType: 'ad_unit',
            entityId: row.id,
            summary: `Deleted the ad unit ${row.name}`,
            details: {
              provider: row.provider.key,
              format: row.format,
              providerUnitId: row.providerUnitId,
              placementKey: row.placement?.key ?? null,
            },
          },
          context,
        );
      });
    },
  };
}
