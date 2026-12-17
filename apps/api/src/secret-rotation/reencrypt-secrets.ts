/**
 * Re-encrypts every stored secret with the current `ENCRYPTION_KEY` (P8-BE-04; the steps are in
 * kyp/runbooks.md, "Rotate a secret"). During a rotation the API runs with the new key as
 * `ENCRYPTION_KEY` and the old one in `ENCRYPTION_KEYS_PREVIOUS`, so old values still decrypt; this moves
 * them to the new key, so the old key can then be removed.
 *
 * - Idempotent: a value already on the current key is left alone, so it can run again at any time.
 * - Checks first, writes after: if any value cannot be decrypted (its key is not configured, or it was
 *   changed), nothing is written and the error names the column and the row.
 * - Never overwrites a newer value: each write only applies while the row still holds the value that was
 *   read, so a secret an admin saves meanwhile is kept (and is already on the new key).
 */
import type { DatabaseClient } from '@zappyo/database';

import type { SecretBox } from '../common/crypto/index.js';

/** One stored encrypted value. */
interface StoredValue {
  id: string;
  value: string;
}

/** A column that holds values made by `encryptSecret()`. */
interface EncryptedColumn {
  /** `table.column`, for logs and errors. */
  name: string;
  read(database: DatabaseClient): Promise<StoredValue[]>;
  /**
   * Replaces `from` with `to` only if the row still holds `from`. True when the row was changed. Plain SQL,
   * so `updated_at` stays: nothing an admin sees changed, and their open edit forms compare it.
   */
  replace(database: DatabaseClient, id: string, from: string, to: string): Promise<boolean>;
}

/** Every encrypted column (kyp/backend/security.md section 5). A new one must be added here. */
export const ENCRYPTED_COLUMNS: readonly EncryptedColumn[] = [
  {
    name: 'admin_users.totp_secret_encrypted',
    read: async (database) =>
      (
        await database.adminUser.findMany({
          where: { totpSecretEncrypted: { not: null } },
          select: { id: true, totpSecretEncrypted: true },
        })
      ).flatMap(({ id, totpSecretEncrypted }) =>
        totpSecretEncrypted === null ? [] : [{ id, value: totpSecretEncrypted }],
      ),
    replace: async (database, id, from, to) =>
      (await database.$executeRaw`
        UPDATE admin_users SET totp_secret_encrypted = ${to}
        WHERE id = ${id}::uuid AND totp_secret_encrypted = ${from}`) === 1,
  },
  {
    name: 'admin_users.totp_pending_secret_encrypted',
    read: async (database) =>
      (
        await database.adminUser.findMany({
          where: { totpPendingSecretEncrypted: { not: null } },
          select: { id: true, totpPendingSecretEncrypted: true },
        })
      ).flatMap(({ id, totpPendingSecretEncrypted }) =>
        totpPendingSecretEncrypted === null ? [] : [{ id, value: totpPendingSecretEncrypted }],
      ),
    replace: async (database, id, from, to) =>
      (await database.$executeRaw`
        UPDATE admin_users SET totp_pending_secret_encrypted = ${to}
        WHERE id = ${id}::uuid AND totp_pending_secret_encrypted = ${from}`) === 1,
  },
  {
    name: 'site_settings.secret_value_encrypted',
    read: async (database) =>
      (
        await database.siteSetting.findMany({
          where: { secretValueEncrypted: { not: null } },
          select: { id: true, secretValueEncrypted: true },
        })
      ).flatMap(({ id, secretValueEncrypted }) =>
        secretValueEncrypted === null ? [] : [{ id, value: secretValueEncrypted }],
      ),
    replace: async (database, id, from, to) =>
      (await database.$executeRaw`
        UPDATE site_settings SET secret_value_encrypted = ${to}
        WHERE id = ${id}::uuid AND secret_value_encrypted = ${from}`) === 1,
  },
  {
    name: 'ad_providers.secret_config_encrypted',
    read: async (database) =>
      (
        await database.adProvider.findMany({
          where: { secretConfigEncrypted: { not: null } },
          select: { id: true, secretConfigEncrypted: true },
        })
      ).flatMap(({ id, secretConfigEncrypted }) =>
        secretConfigEncrypted === null ? [] : [{ id, value: secretConfigEncrypted }],
      ),
    replace: async (database, id, from, to) =>
      (await database.$executeRaw`
        UPDATE ad_providers SET secret_config_encrypted = ${to}
        WHERE id = ${id}::uuid AND secret_config_encrypted = ${from}`) === 1,
  },
];

/** What happened to one column. */
export interface ColumnResult {
  column: string;
  /** Values found in the column. */
  stored: number;
  /** Values moved to the current key. */
  reencrypted: number;
  /** Values on an old key that changed before they could be written; they are on the new key already. */
  changedMeanwhile: number;
}

/** Thrown before anything is written, when a stored value cannot be decrypted. */
export class UnreadableSecretError extends Error {
  constructor(column: string, id: string, reason: string) {
    const sentence = reason.endsWith('.') ? reason : `${reason}.`;
    super(`${column} of row ${id} cannot be decrypted: ${sentence} Nothing was re-encrypted.`);
    this.name = 'UnreadableSecretError';
  }
}

interface PlannedChange {
  column: EncryptedColumn;
  id: string;
  from: string;
  plainText: string;
}

async function planChanges(
  database: DatabaseClient,
  secretBox: SecretBox,
  columns: readonly EncryptedColumn[],
): Promise<{ stored: Map<string, number>; changes: PlannedChange[] }> {
  const stored = new Map<string, number>();
  const changes: PlannedChange[] = [];
  for (const column of columns) {
    const values = await column.read(database);
    stored.set(column.name, values.length);
    for (const { id, value } of values) {
      try {
        const plainText = secretBox.decryptSecret(value);
        if (secretBox.usesOldKey(value)) {
          changes.push({ column, id, from: value, plainText });
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new UnreadableSecretError(column.name, id, reason);
      }
    }
  }
  return { stored, changes };
}

/** Moves every stored secret to the current key. See the file comment for the guarantees. */
export async function reencryptSecrets(
  database: DatabaseClient,
  secretBox: SecretBox,
  columns: readonly EncryptedColumn[] = ENCRYPTED_COLUMNS,
): Promise<ColumnResult[]> {
  const { stored, changes } = await planChanges(database, secretBox, columns);
  const results = new Map<string, ColumnResult>(
    columns.map((column) => [
      column.name,
      {
        column: column.name,
        stored: stored.get(column.name) ?? 0,
        reencrypted: 0,
        changedMeanwhile: 0,
      },
    ]),
  );
  for (const change of changes) {
    const isReplaced = await change.column.replace(
      database,
      change.id,
      change.from,
      secretBox.encryptSecret(change.plainText),
    );
    const result = results.get(change.column.name);
    if (result !== undefined) {
      if (isReplaced) {
        result.reencrypted += 1;
      } else {
        result.changedMeanwhile += 1;
      }
    }
  }
  return [...results.values()];
}
