import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PublicFaqGroup } from '@zappyo/validation';

import { faqCount, FaqGroups } from './faq-groups';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));

const GROUPS: PublicFaqGroup[] = [
  {
    title: 'Playing',
    faqs: [
      { question: 'Are the games free?', answerHtml: '<p>Yes, <strong>all</strong> of them.</p>' },
      { question: 'Do I need an account?', answerHtml: '<p>No.</p>' },
    ],
  },
  {
    title: 'Accounts',
    faqs: [{ question: 'How do I delete my account?', answerHtml: '<p>In Settings.</p>' }],
  },
];

describe('FaqGroups', () => {
  it('shows the groups and their questions in the order the API gives', () => {
    render(<FaqGroups groups={GROUPS} titleLevel="h2" />);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Playing',
      'Accounts',
    ]);
    const questions = [...document.querySelectorAll('summary')].map((s) => s.textContent);
    expect(questions).toEqual([
      'Are the games free?+−',
      'Do I need an account?+−',
      'How do I delete my account?+−',
    ]);
  });

  it('draws each answer through RichText, closed until opened', () => {
    const { container } = render(<FaqGroups groups={GROUPS} titleLevel="h2" />);
    const first = container.querySelector('details');
    expect(first?.open).toBe(false);
    expect(within(first ?? document.body).getByText('all').tagName).toBe('STRONG');
  });

  it('shows nothing the API left out, and can leave out the group titles', () => {
    render(<FaqGroups groups={GROUPS.slice(0, 1)} titleLevel="h3" showTitles={false} />);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('region', { name: 'Playing' })).toBeTruthy();
    expect(screen.queryByText('How do I delete my account?')).toBeNull();
    expect(faqCount(GROUPS)).toBe(3);
  });
});
