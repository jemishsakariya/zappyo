'use client';

import { useMoveToBinWithUndo, type BinnableItem } from '@/hooks/use-move-to-bin-with-undo';

import { useDeleteBlogPost, useRestoreBlogPost } from '../api/blog-posts.queries';

/** Moves a blog post to the bin; the toast offers **Undo** (P8-AD-11). A failed move rejects. */
export function useMovePostToBin(): (post: BinnableItem) => Promise<void> {
  const { mutateAsync: moveToBin } = useDeleteBlogPost();
  const { mutateAsync: restore } = useRestoreBlogPost();
  return useMoveToBinWithUndo({ kind: 'post', moveToBin, restore });
}
