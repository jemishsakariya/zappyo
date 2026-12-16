/**
 * Seeds the policy pages of the CMS (P4-BE-12; kyp/reference/original-spec.md section 13): drafts with
 * starter text the team rewrites, none of them public. Contact us and the FAQ have their own routes and are
 * not CMS pages.
 *
 * The pages with legal weight are marked `needsLegalReview` (kyp/security.md): a lawyer reviews them before
 * launch, and publishing one that is still marked asks for confirmation (`LEGAL_REVIEW_PENDING`). The others
 * are published after the team's own review.
 *
 * A page is created only when no page, deleted or not, has its slug, so a later seed never brings back a
 * page an admin deleted or changes one an admin edited. Each new page gets its first revision, as a page
 * created in the admin panel does.
 */
import type { DatabaseClient } from '../client.js';
import { runInTransaction } from '../transaction.js';

export interface PolicyPage {
  slug: string;
  title: string;
  needsLegalReview: boolean;
  contentHtml: string;
}

const STARTER_NOTE =
  '<p><em>Starter text: replace it with the reviewed wording before this page is published.</em></p>';

function page(
  slug: string,
  title: string,
  needsLegalReview: boolean,
  paragraphs: readonly string[],
): PolicyPage {
  return {
    slug,
    title,
    needsLegalReview,
    contentHtml: [STARTER_NOTE, ...paragraphs].join('\n'),
  };
}

/** The spec's policy pages, in the order the admin list shows them first. */
export const POLICY_PAGES: readonly PolicyPage[] = [
  page('about-us', 'About us', false, [
    '<h2>Who we are</h2>',
    '<p>Zappyo is a free online games website. Every game runs in your browser on desktop, tablet and ' +
      'phone, with nothing to download or install.</p>',
    '<h2>How we choose games</h2>',
    '<p>Our team reviews each game before it goes live, and we keep checking that games work well and ' +
      'stay suitable for our players.</p>',
  ]),
  page('privacy-policy', 'Privacy policy', true, [
    '<h2>What we collect</h2>',
    '<p>Describe the data the site collects: account details, game progress, cookies and similar ' +
      'technologies, and what our advertising and analytics partners receive.</p>',
    '<h2>Why we use it</h2>',
    '<p>Explain each purpose and its legal basis, how long data is kept, and how players can see, change ' +
      'or delete their data.</p>',
    '<h2>Contact</h2>',
    '<p>Say how to reach us about privacy.</p>',
  ]),
  page('terms-and-conditions', 'Terms and conditions', true, [
    '<h2>Using Zappyo</h2>',
    '<p>Set out the rules for using the website and player accounts, and what players may not do.</p>',
    '<h2>Games and content</h2>',
    '<p>Explain who owns the games and content, and the limits of our responsibility.</p>',
  ]),
  page('cookie-policy', 'Cookie policy', true, [
    '<h2>Cookies we use</h2>',
    '<p>List the cookies and similar technologies the site uses, what each is for and how long it ' +
      'lasts.</p>',
    '<h2>Your choices</h2>',
    '<p>Explain how players give, change and withdraw consent.</p>',
  ]),
  page('disclaimer', 'Disclaimer', false, [
    '<p>Explain that games are provided as they are, that some come from other developers, and that ' +
      'links to other websites are not under our control.</p>',
  ]),
  page('developer-terms', 'Developer terms', true, [
    '<h2>Publishing your game on Zappyo</h2>',
    '<p>Set out the terms for developers who submit games: rights, licences, revenue, removal and ' +
      'responsibilities.</p>',
  ]),
  page('submission-guidelines', 'Game submission guidelines', true, [
    '<h2>What we accept</h2>',
    '<p>Describe the game types, technical requirements, content rules and review process for ' +
      'submitted games.</p>',
  ]),
  page('copyright-and-takedown', 'Copyright and takedown policy', true, [
    '<h2>Reporting a copyright problem</h2>',
    '<p>Explain how rights holders report a game, what the report must contain, and how we review it and ' +
      'remove a game when needed.</p>',
  ]),
  page('advertising-policy', 'Advertising policy', false, [
    '<p>Explain how ads appear on the site, how they are chosen, and how players can report an ad.</p>',
  ]),
  page('community-guidelines', 'Community guidelines', false, [
    '<p>Set out the behaviour we expect from players and developers, and what happens when the rules ' +
      'are broken.</p>',
  ]),
  page('content-reporting-policy', 'Content reporting policy', false, [
    '<p>Explain how anyone can report a game or other content, and how reports are handled.</p>',
  ]),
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
