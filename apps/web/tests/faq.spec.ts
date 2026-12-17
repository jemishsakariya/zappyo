/**
 * P4-FE-10: FAQs. The site FAQ page shows the visible groups and questions in the admins' order and leaves
 * out a hidden group and a hidden question; a question opens and closes with the keyboard; the `FAQPage`
 * JSON-LD lists exactly the questions the page shows. A category's FAQ shows beside its About text, with its
 * own `FAQPage`.
 */
import { randomUUID } from 'node:crypto';

import { type Page } from '@playwright/test';
import { z } from 'zod';

import { refreshCaches, revalidateWebsiteTags } from './support/cache-refresh';
import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

/** The one project these tests run in: they change shared data. */
const ONLY_PROJECT = 'Desktop Chromium';

const SUFFIX = randomUUID().slice(0, 8);
const groupIds: string[] = [];
let catalog: Catalog | undefined;

type QuestionSpec = { question: string; answerHtml: string; isVisible?: boolean };

async function insertGroup(spec: {
  scope: 'GLOBAL' | 'CATEGORY';
  categoryId?: string;
  title: string;
  sortOrder: number;
  isVisible?: boolean;
  questions: readonly QuestionSpec[];
}): Promise<void> {
  await withClient(async (client) => {
    const group = await client.query<{ id: string }>(
      `insert into faq_groups (id, scope, category_id, title, is_visible, sort_order, updated_at)
       values (uuidv7(), $1::faq_scope, $2, $3, $4, $5, now()) returning id`,
      [spec.scope, spec.categoryId ?? null, spec.title, spec.isVisible ?? true, spec.sortOrder],
    );
    const groupId = group.rows[0]?.id ?? '';
    groupIds.push(groupId);
    for (const [index, faq] of spec.questions.entries()) {
      await client.query(
        `insert into faqs (id, group_id, question, answer_html, is_visible, sort_order, updated_at)
         values (uuidv7(), $1, $2, $3, $4, $5, now())`,
        [groupId, faq.question, faq.answerHtml, faq.isVisible ?? true, index],
      );
    }
  });
}

/** A JSON-LD script: its nodes, and an `FAQPage`'s questions. */
const JsonLdScriptSchema = z.object({
  '@graph': z.array(
    z.object({
      '@type': z.string(),
      mainEntity: z.array(z.object({ name: z.string() })).optional(),
    }),
  ),
});

/** The questions of the page's `FAQPage` JSON-LD, in order. */
async function faqPageQuestions(page: Page): Promise<string[]> {
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  return scripts
    .flatMap((text) => JsonLdScriptSchema.parse(JSON.parse(text))['@graph'])
    .filter((node) => node['@type'] === 'FAQPage')
    .flatMap((node) => (node.mainEntity ?? []).map((question) => question.name));
}

/** The questions the page shows, in order. */
async function shownQuestions(page: Page): Promise<string[]> {
  const summaries = await page.locator('main details > summary').allInnerTexts();
  return summaries.map((text) => text.replace(/[+−]\s*$/, '').trim());
}

test.describe('FAQs', () => {
  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
  });

  test.afterAll(async () => {
    await withClient(async (client) => {
      await client.query(`delete from faq_groups where id = any($1::uuid[])`, [groupIds]);
    });
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('the FAQ page follows the admins’ groups, order and visibility, and its JSON-LD matches', async ({
    page,
    request,
  }) => {
    await insertGroup({
      scope: 'GLOBAL',
      title: `Second group ${SUFFIX}`,
      sortOrder: 9001,
      questions: [{ question: `Third question ${SUFFIX}?`, answerHtml: '<p>Three.</p>' }],
    });
    await insertGroup({
      scope: 'GLOBAL',
      title: `First group ${SUFFIX}`,
      sortOrder: 9000,
      questions: [
        { question: `First question ${SUFFIX}?`, answerHtml: '<p>One <strong>bold</strong>.</p>' },
        { question: `Hidden question ${SUFFIX}?`, answerHtml: '<p>No.</p>', isVisible: false },
        { question: `Second question ${SUFFIX}?`, answerHtml: '<p>Two.</p>' },
      ],
    });
    await insertGroup({
      scope: 'GLOBAL',
      title: `Hidden group ${SUFFIX}`,
      sortOrder: 9002,
      isVisible: false,
      questions: [{ question: `In a hidden group ${SUFFIX}?`, answerHtml: '<p>No.</p>' }],
    });
    await revalidateWebsiteTags(request, ['faqs']);

    const response = await page.goto('/faq');
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Frequently asked questions' }),
    ).toBeVisible();
    const headings = await page.locator('main h2').allInnerTexts();
    expect(headings.filter((text) => text.endsWith(SUFFIX))).toEqual([
      `First group ${SUFFIX}`,
      `Second group ${SUFFIX}`,
    ]);
    const questions = await shownQuestions(page);
    expect(questions.filter((text) => text.includes(SUFFIX))).toEqual([
      `First question ${SUFFIX}?`,
      `Second question ${SUFFIX}?`,
      `Third question ${SUFFIX}?`,
    ]);
    expect(await faqPageQuestions(page)).toEqual(questions);

    // A question opens and closes from the keyboard.
    const item = page.locator('main details', { hasText: `First question ${SUFFIX}?` });
    const summary = item.locator('summary');
    await summary.focus();
    await expect(item).not.toHaveAttribute('open');
    await page.keyboard.press('Enter');
    await expect(item).toHaveAttribute('open');
    await expect(item.getByText('bold')).toBeVisible();
    await page.keyboard.press('Space');
    await expect(item).not.toHaveAttribute('open');
    await expect(item.getByText('bold')).toBeHidden();
  });

  test('a category’s FAQ shows beside its About text, with matching JSON-LD', async ({
    page,
    request,
  }) => {
    catalog = await createCatalog({
      categories: [{ name: 'Faq Racing', hue: 35, descriptionHtml: '<p>Fast cars.</p>' }],
      games: [{ title: 'Faq Kart', categories: [0] }],
    });
    const category = catalog.categories[0];
    if (category === undefined) {
      throw new Error('The test category was not made.');
    }
    await insertGroup({
      scope: 'CATEGORY',
      categoryId: category.id,
      title: 'Racing help',
      sortOrder: 0,
      questions: [
        { question: 'Which kart is fastest?', answerHtml: '<p>The red one.</p>' },
        { question: 'A hidden one?', answerHtml: '<p>No.</p>', isVisible: false },
      ],
    });
    await refreshCaches(request, ['categories']);
    await revalidateWebsiteTags(request, [`category:${category.slug}`]);

    await page.goto(`/category/${category.slug}`);
    await expect(
      page.getByRole('heading', { level: 2, name: 'About Faq Racing Games' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'FAQ', exact: true })).toBeVisible();
    expect(await shownQuestions(page)).toEqual(['Which kart is fastest?']);
    expect(await faqPageQuestions(page)).toEqual(['Which kart is fastest?']);
  });
});
