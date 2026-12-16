/**
 * Ad providers (P5-BE-02; decision 0027 point 1). The three provider rows are seeded; an admin changes
 * their switch, their public ids and their secrets, never their key.
 *
 * Rules:
 * - Public values are checked with the provider's own strict schema (`AD_PROVIDER_PUBLIC_CONFIG`): an
 *   unknown field or a bad publisher id is `400`.
 * - Secrets (`AD_PROVIDER_SECRET_FIELDS`) are stored together, encrypted, and never returned: the panel sees
 *   `{ isSet }`. A string sets one, `null` clears it, a missing name keeps it; an unknown name is `400`.
 * - A provider cannot be on while a field it needs is empty (`422 AD_PROVIDER_INCOMPLETE`, `details.missing`).
 * - A save sends the `updatedAt` it loaded (`409 STALE_UPDATE` otherwise). Changed public values forget
 *   the last check. The audit entry names changed secrets, never their values.
 * - `test-connection` checks what can be checked without the provider's API (`checkProvider`) and stores
 *   the result; it changes no configuration, so it refreshes no cache and keeps `updatedAt`.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  AD_PROVIDER_FORMATS,
  AD_PROVIDER_NAMES,
  AD_PROVIDER_NEEDS_APPROVAL,
  AD_PROVIDER_PUBLIC_CONFIG,
  AD_PROVIDER_PUBLIC_DEFAULTS,
  AD_PROVIDER_SECRET_FIELDS,
  missingProviderFields,
  type AdminAdProvider,
  type AdProviderCheck,
  type UpdateAdProviderBody,
  type ValidationIssue,
} from '@zappyo/validation';
import { z } from 'zod';

import type { JsonObject } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { SecretBox } from '../../common/crypto/index.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdsChanges } from './ads.changes.js';
import type { AdProviderRow, AdsRepository } from './ads.repository.js';
import { checkProvider, storedPublicConfigOf } from './ads.rules.js';

export interface AdProvidersService {
  list(): Promise<AdminAdProvider[]>;
  update(
    actor: AdminSessionContext,
    providerId: string,
    body: UpdateAdProviderBody,
    context: RequestContext,
  ): Promise<AdminAdProvider>;
  testConnection(
    actor: AdminSessionContext,
    providerId: string,
    context: RequestContext,
  ): Promise<AdProviderCheck>;
}

export interface AdProvidersServiceDependencies {
  database: DatabaseClient;
  repository: AdsRepository;
  changes: AdsChanges;
  secretBox: SecretBox;
  clock: Clock;
  /** The saved `ads.txt`, which the AdSense check reads. */
  readAdsTxt: () => Promise<string>;
}

const StoredSecretsSchema = z.record(z.string(), z.string());
/** Values that passed a provider schema are plain JSON; this gives them the JSON type Prisma takes. */
const JsonObjectSchema: z.ZodType<JsonObject> = z.record(z.string(), z.json());

const NOT_FOUND_MESSAGE = 'This ad provider does not exist.';

function staleUpdate(): ConflictError {
  return new ConflictError(
    'STALE_UPDATE',
    'Someone else changed this provider. Reload and try again.',
  );
}

function invalid(issues: ValidationIssue[]): ValidationError {
  return new ValidationError('VALIDATION_ERROR', 'Some provider values are not valid.', issues);
}

export function createAdProvidersService({
  database,
  repository,
  changes,
  secretBox,
  clock,
  readAdsTxt,
}: AdProvidersServiceDependencies): AdProvidersService {
  function secretsOf(row: AdProviderRow): Record<string, string> {
    if (row.secretConfigEncrypted === null) {
      return {};
    }
    return StoredSecretsSchema.parse(
      JSON.parse(secretBox.decryptSecret(row.secretConfigEncrypted)),
    );
  }

  function present(row: AdProviderRow): AdminAdProvider {
    const publicConfig = storedPublicConfigOf(row.key, row.publicConfig);
    const stored = secretsOf(row);
    return {
      id: row.id,
      key: row.key,
      name: AD_PROVIDER_NAMES[row.key],
      formats: [...AD_PROVIDER_FORMATS[row.key]],
      isEnabled: row.isEnabled,
      publicConfig,
      secrets: Object.fromEntries(
        AD_PROVIDER_SECRET_FIELDS[row.key].map((name) => [name, { isSet: name in stored }]),
      ),
      missingFields: missingProviderFields(row.key, publicConfig),
      needsApproval: AD_PROVIDER_NEEDS_APPROVAL[row.key],
      connectionStatus: row.connectionStatus,
      connectionMessage: row.connectionMessage,
      lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async function load(providerId: string): Promise<AdProviderRow> {
    const row = await repository.findProvider(database, providerId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  /** The public values after the save, checked with the provider's schema. */
  function nextPublicConfig(
    row: AdProviderRow,
    sent: UpdateAdProviderBody['publicConfig'],
  ): Record<string, unknown> {
    if (sent === undefined) {
      return storedPublicConfigOf(row.key, row.publicConfig);
    }
    const parsed = AD_PROVIDER_PUBLIC_CONFIG[row.key].safeParse({
      ...AD_PROVIDER_PUBLIC_DEFAULTS[row.key],
      ...sent,
    });
    if (!parsed.success) {
      throw invalid(
        parsed.error.issues.map((issue) => ({
          path: ['publicConfig', ...issue.path.map(String)].join('.'),
          message: issue.message,
        })),
      );
    }
    return parsed.data;
  }

  /** The secrets after the save, and the names set and cleared. */
  function nextSecrets(
    row: AdProviderRow,
    sent: UpdateAdProviderBody['secrets'],
  ): { next: Record<string, string>; set: string[]; cleared: string[] } {
    const allowed = AD_PROVIDER_SECRET_FIELDS[row.key];
    const unknown = Object.keys(sent ?? {}).filter((name) => !allowed.includes(name));
    if (unknown.length > 0) {
      throw invalid(
        unknown.map((name) => ({
          path: `secrets.${name}`,
          message: 'This provider has no secret with this name.',
        })),
      );
    }
    const next = secretsOf(row);
    const set: string[] = [];
    const cleared: string[] = [];
    for (const [name, value] of Object.entries(sent ?? {})) {
      if (value === null) {
        if (name in next) {
          delete next[name];
          cleared.push(name);
        }
      } else if (next[name] !== value) {
        next[name] = value;
        set.push(name);
      }
    }
    return { next, set, cleared };
  }

  return {
    async list() {
      return (await repository.listProviders(database)).map(present);
    },

    async update(actor, providerId, body, context) {
      const saved = await changes.run('provider', context, async (transaction) => {
        const row = await repository.findProvider(transaction, providerId);
        if (row === null) {
          throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
        }
        if (row.updatedAt.toISOString() !== body.updatedAt) {
          throw staleUpdate();
        }
        const before = storedPublicConfigOf(row.key, row.publicConfig);
        const publicConfig = nextPublicConfig(row, body.publicConfig);
        const secrets = nextSecrets(row, body.secrets);
        const isEnabled = body.isEnabled ?? row.isEnabled;
        const missing = missingProviderFields(row.key, publicConfig);
        if (isEnabled && missing.length > 0) {
          throw new BusinessRuleError(
            'AD_PROVIDER_INCOMPLETE',
            'Fill in the missing fields before switching this provider on.',
            { missing },
          );
        }
        const configChanged = JSON.stringify(before) !== JSON.stringify(publicConfig);
        const secretsChanged = secrets.set.length + secrets.cleared.length > 0;
        const updated = await repository.updateProvider(
          transaction,
          row.id,
          {
            isEnabled,
            publicConfig: JsonObjectSchema.parse(publicConfig),
            ...(secretsChanged
              ? {
                  secretConfigEncrypted:
                    Object.keys(secrets.next).length === 0
                      ? null
                      : secretBox.encryptSecret(JSON.stringify(secrets.next)),
                }
              : {}),
            clearCheck: configChanged,
          },
          row.updatedAt,
          clock.now(),
        );
        if (!updated) {
          throw staleUpdate();
        }
        const name = AD_PROVIDER_NAMES[row.key];
        let summary = `Changed ${name}`;
        if (isEnabled !== row.isEnabled) {
          summary = isEnabled ? `Switched ${name} on` : `Switched ${name} off`;
        }
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.provider_updated',
            entityType: 'ad_provider',
            entityId: row.id,
            summary,
            details: {
              key: row.key,
              before: { isEnabled: row.isEnabled, publicConfig: before },
              after: { isEnabled, publicConfig },
              // Names only: a secret value never reaches the audit log.
              encryptedFields: { set: secrets.set, cleared: secrets.cleared },
            },
          },
          context,
        );
        return row.id;
      });
      return present(await load(saved));
    },

    async testConnection(actor, providerId, context) {
      const adsTxt = await readAdsTxt();
      const checked = await runInTransaction(database, async (transaction) => {
        const row = await repository.findProvider(transaction, providerId);
        if (row === null) {
          throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
        }
        const check = checkProvider(
          row.key,
          storedPublicConfigOf(row.key, row.publicConfig),
          adsTxt,
        );
        const saved = await repository.saveProviderCheck(transaction, row, {
          status: check.status,
          message: check.message,
          checkedAt: clock.now(),
        });
        await changes.record(
          transaction,
          actor,
          {
            action: 'ads.provider_checked',
            entityType: 'ad_provider',
            entityId: row.id,
            summary: `Checked ${AD_PROVIDER_NAMES[row.key]}: ${check.status}`,
            details: { key: row.key, status: check.status, message: check.message },
          },
          context,
        );
        return saved;
      });
      return {
        connectionStatus: checked.connectionStatus,
        connectionMessage: checked.connectionMessage,
        lastCheckedAt: (checked.lastCheckedAt ?? clock.now()).toISOString(),
      };
    },
  };
}
