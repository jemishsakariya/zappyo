/**
 * Test-data factory for games (kyp/backend/testing.md section 2): a draft that meets every publish
 * requirement, so a test can publish it through the admin routes and see the real side effects (catalogue
 * counts, public lists).
 */
import { randomBytes } from 'node:crypto';

import type { DatabaseClient } from '@zappyo/database';

export interface CreateReadyGameOptions {
  /** The admin recorded as the build's uploader. */
  adminUserId: string;
  /** The primary category; every game needs one to publish. */
  categoryId: string;
  /** More categories besides the primary one. */
  otherCategoryIds?: readonly string[];
  tagIds?: readonly string[];
  /** Text a search can match (P3-BE-04); every game is "Car Racing" otherwise. */
  title?: string;
  shortDescription?: string;
  longDescriptionHtml?: string;
}

export interface CreatedReadyGame {
  id: string;
  slug: string;
}

function unique(): string {
  return randomBytes(5).toString('hex');
}

/** A `DRAFT` with a primary category, icon, thumbnail, licence, devices and a ready active build. */
export async function createReadyGame(
  database: DatabaseClient,
  {
    adminUserId,
    categoryId,
    otherCategoryIds = [],
    tagIds = [],
    title = 'Car Racing',
    shortDescription = 'Race cars.',
    longDescriptionHtml = '<p>Race cars around the track.</p>',
  }: CreateReadyGameOptions,
): Promise<CreatedReadyGame> {
  const game = await database.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title,
      integrationMethod: 'ZIP_UPLOAD',
      shortDescription,
      longDescriptionHtml,
      primaryCategoryId: categoryId,
      licenseInfo: 'Licensed from the developer.',
      isLicenseConfirmed: true,
      supportedDevices: ['DESKTOP', 'PHONE'],
    },
    select: { id: true, slug: true },
  });
  await database.gameCategory.createMany({
    data: [categoryId, ...otherCategoryIds].map((id) => ({ gameId: game.id, categoryId: id })),
  });
  await database.gameTag.createMany({
    data: tagIds.map((tagId) => ({ gameId: game.id, tagId })),
  });
  for (const role of ['ICON', 'THUMBNAIL'] as const) {
    const asset = await database.mediaAsset.create({
      data: {
        kind: 'IMAGE',
        status: 'READY',
        storagePrefix: `media/${unique()}/`,
        originalFileName: 'image.png',
        mimeType: 'image/png',
        sizeBytes: 100n,
        checksumSha256: '0'.repeat(64),
      },
    });
    await database.gameMedia.create({ data: { gameId: game.id, mediaAssetId: asset.id, role } });
  }
  const build = await database.gameBuild.create({
    data: {
      gameId: game.id,
      versionNumber: 1,
      status: 'READY',
      storagePrefix: 'games/unused/',
      entryPoint: 'index.html',
      detectedGameType: 'HTML5',
      uploadedByAdminId: adminUserId,
    },
  });
  await database.game.update({ where: { id: game.id }, data: { activeBuildId: build.id } });
  await database.gameRuntimeConfig.create({ data: { gameId: game.id } });
  return game;
}
