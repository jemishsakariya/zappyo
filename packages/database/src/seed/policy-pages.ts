/**
 * Seeds the policy pages of the CMS (P4-BE-12; kyp/reference/original-spec.md section 13) as drafts, none
 * of them public. Contact us and the FAQ have their own routes and are not CMS pages. The texts are complete
 * (P8-BE-19), one file per page in `policy-texts/`, apart from the `[OWNER: …]` placeholders an admin
 * fills in (`policy-texts/owner-placeholders.ts`).
 *
 * The pages with legal weight are marked `needsLegalReview` (kyp/security.md section 6): a lawyer reviews
 * them before launch, and publishing one that is still marked asks for confirmation
 * (`LEGAL_REVIEW_PENDING`). The others are published after the team's own review.
 *
 * A page is created only when no page, deleted or not, has its slug, so a later seed never brings back a
 * page an admin deleted or changes one an admin edited (and a database seeded before P8-BE-19 keeps the
 * older text). Each new page gets its first revision, as a page created in the admin panel does.
 */
import type { DatabaseClient } from '../client.js';
import { runInTransaction } from '../transaction.js';
import { ABOUT_US } from './policy-texts/about-us.js';
import { ADVERTISING_POLICY } from './policy-texts/advertising-policy.js';
import { COMMUNITY_GUIDELINES } from './policy-texts/community-guidelines.js';
import { CONTENT_REPORTING_POLICY } from './policy-texts/content-reporting-policy.js';
import { COOKIE_POLICY } from './policy-texts/cookie-policy.js';
import { COPYRIGHT_AND_TAKEDOWN } from './policy-texts/copyright-and-takedown.js';
import { DEVELOPER_TERMS } from './policy-texts/developer-terms.js';
import { DISCLAIMER } from './policy-texts/disclaimer.js';
import type { PolicyPage } from './policy-texts/policy-html.js';
import { PRIVACY_POLICY } from './policy-texts/privacy-policy.js';
import { SUBMISSION_GUIDELINES } from './policy-texts/submission-guidelines.js';
import { TERMS_AND_CONDITIONS } from './policy-texts/terms-and-conditions.js';

export type { PolicyPage } from './policy-texts/policy-html.js';

/** The spec's policy pages, in the order the admin list shows them first. */
export const POLICY_PAGES: readonly PolicyPage[] = [
  ABOUT_US,
  PRIVACY_POLICY,
  TERMS_AND_CONDITIONS,
  COOKIE_POLICY,
  DISCLAIMER,
  DEVELOPER_TERMS,
  SUBMISSION_GUIDELINES,
  COPYRIGHT_AND_TAKEDOWN,
  ADVERTISING_POLICY,
  COMMUNITY_GUIDELINES,
  CONTENT_REPORTING_POLICY,
];

export interface PolicyPagesSeedReport {
  /** Slugs of the pages created; empty when every page already existed. */
  pagesCreated: string[];
}

export async function seedPolicyPages(database: DatabaseClient): Promise<PolicyPagesSeedReport> {
  return runInTransaction(database, async (transaction) => {
    const existing = await transaction.contentPage.findMany({
      where: { slug: { in: POLICY_PAGES.map((policy) => policy.slug) } },
      select: { slug: true },
    });
    const taken = new Set(existing.map((row) => row.slug));
    const created: string[] = [];
    for (const policy of POLICY_PAGES) {
      if (taken.has(policy.slug)) {
        continue;
      }
      const { id } = await transaction.contentPage.create({
        data: {
          slug: policy.slug,
          title: policy.title,
          contentHtml: policy.contentHtml,
          status: 'DRAFT',
          needsLegalReview: policy.needsLegalReview,
        },
        select: { id: true },
      });
      await transaction.contentRevision.create({
        data: {
          entityType: 'CONTENT_PAGE',
          entityId: id,
          revisionNumber: 1,
          title: policy.title,
          contentHtml: policy.contentHtml,
        },
      });
      created.push(policy.slug);
    }
    return { pagesCreated: created };
  });
}
