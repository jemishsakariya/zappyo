/**
 * Draft posts for the website's preview mode, `GET /v1/preview/blog/posts/{postId}?token=` (P4-BE-07,
 * built with P4-BE-08). The token must be a valid, unexpired content preview token for this exact post,
 * issued to an admin who still may manage the blog. The answer is the post as it is now, whatever its status.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PreviewBlogPost } from '@zappyo/validation';

import type { ContentPreviewTokens } from '../../common/content/content-preview-tokens.js';
import { adminMayStillPreview } from '../../common/content/preview-access.js';
import { ForbiddenError, NotFoundError } from '../../common/errors/index.js';
import type { BlogPostRow, BlogPostsRepository } from './blogs.repository.js';
import type { PublicPostFields } from './blogs.public-service.js';

export interface BlogPostPreviewServiceDependencies {
  database: DatabaseClient;
  repository: Pick<BlogPostsRepository, 'findById'>;
  previewTokens: Pick<ContentPreviewTokens, 'read'>;
  /** Builds the post page as the public would see it (`createPublicPostBuilder`). */
  buildPost: (row: BlogPostRow) => Promise<PublicPostFields>;
}

export interface BlogPostPreviewService {
  get(postId: string, token: string): Promise<PreviewBlogPost>;
}

const REFUSED_MESSAGE = 'This preview link is not valid or has expired. Open the preview again.';

export function createBlogPostPreviewService({
  database,
  repository,
  previewTokens,
  buildPost,
}: BlogPostPreviewServiceDependencies): BlogPostPreviewService {
  return {
    async get(postId, token) {
      const grant = previewTokens.read(token);
      if (
        grant?.kind !== 'blog-post' ||
        grant.itemId !== postId ||
        !(await adminMayStillPreview(database, grant.adminUserId, 'blog.manage'))
      ) {
        throw new ForbiddenError('FORBIDDEN', REFUSED_MESSAGE);
      }
      const row = await repository.findById(database, postId);
      if (row === null) {
        throw new NotFoundError('NOT_FOUND', 'This post does not exist.');
      }
      return {
        ...(await buildPost(row)),
        status: row.status,
        publishedAt: row.publishedAt?.toISOString() ?? null,
      };
    },
  };
}
