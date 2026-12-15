/**
 * Homepage sections for admins: list, create, change, reorder, hand-picked games, delete
 * (kyp/backend/api-design.md, homepage; decision BE-0017).
 *
 * Rules:
 * - Each type has its own settings (`HOMEPAGE_SECTION_SETTINGS`); they are checked on save and stored with
 *   their defaults filled in. A category or collection section must point at one that exists.
 * - An intro text (`SEO_TEXT`) is sanitised on save.
 * - The order is saved whole: every section, once.
 * - Changes check the `updatedAt` the form loaded and are audit-logged in their own transaction.
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import { createSlug } from '@zappyo/utilities';
import {
  HOMEPAGE_GAME_SECTION_TYPES,
  HOMEPAGE_MANUAL_GAMES_TYPES,
  HOMEPAGE_MAX_SECTIONS,
  HOMEPAGE_SECTION_SETTINGS,
  HOMEPAGE_SECTION_TYPES,
  parseHomepageSectionSettings,
  type AdminHomepageSection,
  type CreateHomepageSectionBody,
  type HomepageSectionType,
  type HomepageSectionTypeInfo,
  type ReorderHomepageSectionsBody,
  type ReplaceHomepageSectionGamesBody,
  type UpdateHomepageSectionBody,
} from '@zappyo/validation';

import { z } from 'zod';

import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { AuditLog, JsonObject } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { tagsForHomepageChange } from './homepage.cache-tags.js';
import { auditSnapshot, toAdminHomepageSection } from './homepage.mapper.js';
import type { Database, HomepageRepository, HomepageSectionRow } from './homepage.repository.js';

export interface HomepageService {
  sectionTypes(): HomepageSectionTypeInfo[];
  list(): Promise<AdminHomepageSection[]>;
  create(
    actor: AdminSessionContext,
    body: CreateHomepageSectionBody,
    context: RequestContext,
  ): Promise<AdminHomepageSection>;
  update(
    actor: AdminSessionContext,
    sectionId: string,
    body: UpdateHomepageSectionBody,
    context: RequestContext,
  ): Promise<AdminHomepageSection>;
  reorder(
    actor: AdminSessionContext,
    body: ReorderHomepageSectionsBody,
    context: RequestContext,
  ): Promise<AdminHomepageSection[]>;
  replaceGames(
    actor: AdminSessionContext,
    sectionId: string,
    body: ReplaceHomepageSectionGamesBody,
    context: RequestContext,
  ): Promise<AdminHomepageSection>;
  remove(actor: AdminSessionContext, sectionId: string, context: RequestContext): Promise<void>;
}

export interface HomepageServiceDependencies {
  database: DatabaseClient;
  repository: HomepageRepository;
  publicUrls: Pick<PublicUrls, 'media'>;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
}

/** Settings checked by their type's schema are plain JSON; this gives them the stored type. */
const JsonObjectSchema: z.ZodType<JsonObject> = z.record(z.string(), z.json());

const NOT_FOUND_MESSAGE = 'This homepage section does not exist.';
const STALE_MESSAGE = 'Someone else changed this section. Reload and try again.';

const GAME_TYPES: ReadonlySet<HomepageSectionType> = new Set(HOMEPAGE_GAME_SECTION_TYPES);
const MANUAL_TYPES: ReadonlySet<HomepageSectionType> = new Set(HOMEPAGE_MANUAL_GAMES_TYPES);
const PER_VISITOR_TYPES: ReadonlySet<HomepageSectionType> = new Set([
  'RECENTLY_PLAYED',
  'FAVORITES',
]);

export function createHomepageService({
  database,
  repository,
  publicUrls,
  sanitizeHtml,
  audit,
  clock,
  cacheInvalidator,
}: HomepageServiceDependencies): HomepageService {
  /** Call after the commit: the website's homepage follows at once. */
  async function refreshHomepage(context: RequestContext): Promise<void> {
    await cacheInvalidator.invalidate(tagsForHomepageChange(), context);
  }

  async function loadSection(client: Database, sectionId: string): Promise<HomepageSectionRow> {
    const row = await repository.findById(client, sectionId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  async function loadFull(client: Database, sectionId: string): Promise<AdminHomepageSection> {
    const row = await loadSection(client, sectionId);
    const games = await repository.findGames(client, [row.id]);
    return toAdminHomepageSection(row, games.get(row.id) ?? [], publicUrls);
  }

  async function listAll(client: Database): Promise<AdminHomepageSection[]> {
    const rows = await repository.list(client);
    const games = await repository.findGames(
      client,
      rows.map((row) => row.id),
    );
    return rows.map((row) => toAdminHomepageSection(row, games.get(row.id) ?? [], publicUrls));
  }

  /**
   * Checks the settings against the type, fills in the defaults, sanitises an intro text and makes sure a
   * category or collection section points at one that exists.
   */
  async function checkedSettings(
    client: Database,
    type: HomepageSectionType,
    input: unknown,
  ): Promise<JsonObject> {
    const parsed = parseHomepageSectionSettings(type, input);
    if (!parsed.success) {
      throw new ValidationError(
        'VALIDATION_ERROR',
        'The section settings do not fit its type.',
        parsed.error.issues.map((issue) => ({
          path: ['settings', ...issue.path.map(String)].join('.'),
          message: issue.message,
        })),
      );
    }
    const settings = JsonObjectSchema.parse(parsed.data);
    if (type === 'SEO_TEXT' && typeof settings.bodyHtml === 'string') {
      return { ...settings, bodyHtml: sanitizeHtml(settings.bodyHtml) };
    }
    if (type === 'CATEGORY' && typeof settings.categoryId === 'string') {
      if (!(await repository.categoryExists(client, settings.categoryId))) {
        throw new ValidationError('VALIDATION_ERROR', 'The chosen category does not exist.');
      }
    }
    if (type === 'COLLECTION' && typeof settings.collectionId === 'string') {
      if (!(await repository.collectionExists(client, settings.collectionId))) {
        throw new ValidationError('VALIDATION_ERROR', 'The chosen collection does not exist.');
      }
    }
    return settings;
  }

  /** A key made from the title, unique among sections. */
  async function newKey(client: Database, title: string): Promise<string> {
    const base = createSlug(title).slice(0, 60) || 'section';
    for (let attempt = 1; ; attempt += 1) {
      const key = attempt === 1 ? base : `${base}-${String(attempt)}`;
      if (!(await repository.keyExists(client, key))) {
        return key;
      }
    }
  }

  async function record(
    transaction: Transaction,
    actor: AdminSessionContext,
    context: RequestContext,
    entry: {
      action:
        | 'homepage.section_created'
        | 'homepage.section_updated'
        | 'homepage.sections_reordered'
        | 'homepage.section_games_replaced'
        | 'homepage.section_deleted';
      entityId: string | null;
      summary: string;
      details: Record<string, unknown>;
    },
  ) {
    await audit.record(
      {
        adminUserId: actor.adminUserId,
        action: entry.action,
        entityType: 'homepage_section',
        entityId: entry.entityId,
        summary: entry.summary,
        details: entry.details,
        context,
      },
      transaction,
    );
  }

  return {
    sectionTypes() {
      return HOMEPAGE_SECTION_TYPES.map((type) => {
        const defaults = HOMEPAGE_SECTION_SETTINGS[type].safeParse({});
        return {
          type,
          hasGames: GAME_TYPES.has(type),
          allowsManualGames: MANUAL_TYPES.has(type),
          isPerVisitor: PER_VISITOR_TYPES.has(type),
          defaultSettings: defaults.success ? defaults.data : null,
        };
      });
    },

    async list() {
      return listAll(database);
    },

    async create(actor, body, context) {
      const result = await runInTransaction(database, async (transaction) => {
        if ((await repository.list(transaction)).length >= HOMEPAGE_MAX_SECTIONS) {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            `The homepage holds at most ${String(HOMEPAGE_MAX_SECTIONS)} sections.`,
          );
        }
        const settings = await checkedSettings(transaction, body.type, body.settings);
        const { id } = await repository.create(
          transaction,
          {
            key: await newKey(transaction, body.title),
            title: body.title,
            type: body.type,
            settings,
            isVisible: body.isVisible,
          },
          await repository.nextSortOrder(transaction),
        );
        const created = await loadSection(transaction, id);
        await record(transaction, actor, context, {
          action: 'homepage.section_created',
          entityId: id,
          summary: `Added homepage section ${created.title}`,
          details: { after: auditSnapshot(created) },
        });
        return toAdminHomepageSection(created, [], publicUrls);
      });
      await refreshHomepage(context);
      return result;
    },

    async update(actor, sectionId, { updatedAt, ...change }, context) {
      const result = await runInTransaction(database, async (transaction) => {
        const before = await loadSection(transaction, sectionId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const type = change.type ?? before.type;
        // A new type starts from its own defaults unless settings come with it.
        const settings =
          change.settings !== undefined || change.type !== undefined
            ? await checkedSettings(
                transaction,
                type,
                change.settings ?? (change.type === before.type ? before.settings : {}),
              )
            : undefined;
        const saved = await repository.update(
          transaction,
          sectionId,
          { title: change.title, type: change.type, settings, isVisible: change.isVisible },
          before.updatedAt,
          clock.now(),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadSection(transaction, sectionId);
        await record(transaction, actor, context, {
          action: 'homepage.section_updated',
          entityId: sectionId,
          summary: `Changed homepage section ${after.title}`,
          details: { before: auditSnapshot(before), after: auditSnapshot(after) },
        });
        return loadFull(transaction, sectionId);
      });
      await refreshHomepage(context);
      return result;
    },

    async reorder(actor, { sectionIds }, context) {
      const result = await runInTransaction(database, async (transaction) => {
        const rows = await repository.list(transaction);
        const known = new Set(rows.map((row) => row.id));
        if (sectionIds.length !== rows.length || sectionIds.some((id) => !known.has(id))) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'List every homepage section once. Reload and try again.',
          );
        }
        await repository.setOrder(transaction, sectionIds);
        await record(transaction, actor, context, {
          action: 'homepage.sections_reordered',
          entityId: null,
          summary: 'Changed the order of the homepage sections',
          details: { before: rows.map((row) => row.id), after: sectionIds },
        });
        return listAll(transaction);
      });
      await refreshHomepage(context);
      return result;
    },

    async replaceGames(actor, sectionId, { gameIds, updatedAt }, context) {
      const result = await runInTransaction(database, async (transaction) => {
        const section = await loadSection(transaction, sectionId);
        if (updatedAt !== section.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        if (!MANUAL_TYPES.has(section.type)) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'This type of section has no hand-picked games.',
          );
        }
        const existing = await repository.existingGameIds(transaction, gameIds);
        if (existing.length !== gameIds.length) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'Some of the chosen games do not exist or are in the bin. Reload and choose again.',
          );
        }
        const before = await repository.findGameIds(transaction, [sectionId]);
        await repository.replaceGames(transaction, sectionId, gameIds);
        // The list is part of the section: saving it moves `updatedAt`, so an older form is refused.
        const saved = await repository.update(
          transaction,
          sectionId,
          {},
          section.updatedAt,
          clock.now(),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await record(transaction, actor, context, {
          action: 'homepage.section_games_replaced',
          entityId: sectionId,
          summary: `Changed the games of homepage section ${section.title}`,
          details: { before: before.get(sectionId) ?? [], after: gameIds },
        });
        return loadFull(transaction, sectionId);
      });
      await refreshHomepage(context);
      return result;
    },

    async remove(actor, sectionId, context) {
      await runInTransaction(database, async (transaction) => {
        const section = await loadSection(transaction, sectionId);
        await repository.remove(transaction, sectionId);
        await record(transaction, actor, context, {
          action: 'homepage.section_deleted',
          entityId: sectionId,
          summary: `Deleted homepage section ${section.title}`,
          details: { before: auditSnapshot(section) },
        });
      });
      await refreshHomepage(context);
    },
  };
}
