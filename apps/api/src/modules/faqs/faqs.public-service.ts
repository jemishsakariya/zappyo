/**
 * The FAQs the website shows (P4-BE-10): the site and developer FAQs by scope (`GET /v1/faqs`), and a
 * game's or category's groups for their pages. Only visible groups with at least one visible question
 * appear, each with its visible questions, all in order.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicFaqGroup, PublicFaqScope } from '@zappyo/validation';

import { toPublicFaqGroup } from './faqs.mapper.js';
import type { FaqGroupPlace, FaqsRepository } from './faqs.repository.js';

export interface PublicFaqs {
  forScope(scope: PublicFaqScope): Promise<PublicFaqGroup[]>;
  forGame(gameId: string): Promise<PublicFaqGroup[]>;
  forCategory(categoryId: string): Promise<PublicFaqGroup[]>;
}

export function createPublicFaqs({
  database,
  repository,
}: {
  database: DatabaseClient;
  repository: Pick<FaqsRepository, 'findPublic'>;
}): PublicFaqs {
  async function groupsOf(place: FaqGroupPlace): Promise<PublicFaqGroup[]> {
    return (await repository.findPublic(database, place)).map(toPublicFaqGroup);
  }

  return {
    forScope: (scope) => groupsOf({ scope, gameId: null, categoryId: null }),
    forGame: (gameId) => groupsOf({ scope: 'GAME', gameId, categoryId: null }),
    forCategory: (categoryId) => groupsOf({ scope: 'CATEGORY', gameId: null, categoryId }),
  };
}
