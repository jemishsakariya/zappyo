import type { JSX } from 'react';

import type { PublicFaqGroup } from '@zappyo/validation';
import { FaqItem } from '@zappyo/ui';

import { RichText } from '@/components/rich-text';

export type FaqGroupsProps = {
  /** The groups as the API gives them: visible ones only, questions in order. */
  groups: readonly PublicFaqGroup[];
  /** The heading level of each group's title: `h2` on the FAQ page, `h3` inside a page's FAQ block. */
  titleLevel: 'h2' | 'h3';
  /**
   * Whether to show the group titles. A page block with one group shows only its questions, under the
   * block's own heading.
   */
  showTitles?: boolean;
};

/**
 * FAQ groups (P4-FE-10): each group's title and its questions as `FaqItem`s, the answers through `RichText`
 * (cleaned again). The order and what shows are the API's; nothing is sorted or hidden here, so the
 * `FAQPage` JSON-LD built from the same groups matches what the page shows.
 */
export function FaqGroups({ groups, titleLevel, showTitles = true }: FaqGroupsProps): JSX.Element {
  const Title = titleLevel;
  return (
    <div className="flex flex-col gap-6">
      {groups.map((group, index) => (
        <section
          key={`${String(index)}-${group.title}`}
          aria-label={showTitles ? undefined : group.title}
          className="flex flex-col gap-3"
        >
          {showTitles ? <Title className="text-title-card">{group.title}</Title> : null}
          <ul className="flex flex-col gap-2">
            {group.faqs.map((faq) => (
              <li key={faq.question}>
                <FaqItem
                  question={faq.question}
                  answer={<RichText html={faq.answerHtml} className="text-body-sm text-mute" />}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The number of questions the groups show. */
export function faqCount(groups: readonly PublicFaqGroup[]): number {
  return groups.reduce((count, group) => count + group.faqs.length, 0);
}
