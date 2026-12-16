/** Turns blog category, tag and author rows into the admin contracts (P4-BE-08). */
import type { PublicUrls } from '@zappyo/storage';
import type { AdminBlogAuthor, AdminBlogCategory, AdminBlogTag } from '@zappyo/validation';

import { toMediaAssetSummary } from '../../common/media/media-urls.js';
import type { BlogAuthorRow, BlogCategoryRow, BlogTagRow } from './blog-taxonomy.repository.js';

export function toAdminBlogCategory(row: BlogCategoryRow): AdminBlogCategory {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    postsCount: row.postsCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminBlogTag(row: BlogTagRow): AdminBlogTag {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    postsCount: row.postsCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminBlogAuthor(
  row: BlogAuthorRow,
  publicUrls: Pick<PublicUrls, 'media'>,
): AdminBlogAuthor {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    bio: row.bio,
    avatarMediaId: row.avatarMediaId,
    avatar: row.avatar === null ? null : toMediaAssetSummary(row.avatar, publicUrls),
    adminUserId: row.adminUserId,
    postsCount: row.postsCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The fields an audit entry keeps; never media URLs. */
export function taxonomyAuditSnapshot(
  row: BlogCategoryRow | BlogTagRow | BlogAuthorRow,
): Record<string, unknown> {
  const { createdAt: _createdAt, updatedAt: _updatedAt, postsCount: _postsCount, ...rest } = row;
  if ('avatar' in rest) {
    const { avatar: _avatar, ...author } = rest;
    return author;
  }
  return rest;
}
