/**
 * What happens to a category's FAQ groups when the category goes (P4-BE-10). The categories service calls
 * these inside its transaction:
 *
 * - A merge moves the groups to the target category, after the target's own groups, in their order.
 * - A delete removes them with their questions. (The foreign key cascades only on a hard delete, and
 *   categories are soft deleted.)
 *
 * A game's groups need nothing: a game in the bin keeps them, and a game deleted forever takes them with it
 * (the foreign key cascades).
 */
import type { Transaction } from '@zappyo/database';

export async function moveCategoryFaqGroups(
  transaction: Transaction,
  sourceCategoryId: string,
  targetCategoryId: string,
): Promise<void> {
  const [groups, { _max }] = await Promise.all([
    transaction.faqGroup.findMany({
      where: { categoryId: sourceCategoryId },
      select: { id: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
    transaction.faqGroup.aggregate({
      where: { categoryId: targetCategoryId },
      _max: { sortOrder: true },
    }),
  ]);
  const first = _max.sortOrder === null ? 0 : _max.sortOrder + 1;
  for (const [index, group] of groups.entries()) {
    await transaction.faqGroup.update({
      where: { id: group.id },
      data: { categoryId: targetCategoryId, sortOrder: first + index },
    });
  }
}

export async function deleteCategoryFaqGroups(
  transaction: Transaction,
  categoryId: string,
): Promise<void> {
  await transaction.faqGroup.deleteMany({ where: { categoryId } });
}
