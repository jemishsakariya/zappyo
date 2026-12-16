'use client';

import type { PermissionKey } from '@zappyo/validation';
import { Plus } from 'lucide-react';
import { useRef, type JSX } from 'react';

import { Button, Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { useCan } from '@/hooks/use-can';

import { useFaqGroups } from '../api/faqs.queries';
import type { FaqOwner } from '../lib/group-form';

import { FaqGroupCard } from './faq-group-card';
import { useFaqGroupDialogs } from './use-faq-group-dialogs';

type OwnerFaqsSectionProps = {
  owner: FaqOwner;
  /** The host editor's own edit permission (`games.edit`, `categories.manage`); `faqs.manage` also works. */
  hostPermission: PermissionKey;
  /** Shown, not changeable: a game in the bin. */
  readOnly?: boolean | undefined;
};

/**
 * The FAQs of one game or category (P4-AD-15), in its editor: its groups, each with its questions, and a
 * way to add a group. They save with `faqs.manage` or the host's edit permission (decision 0025 point 3),
 * so a Content Manager edits a game's FAQs while the rest of the Content tab is read only. Without either,
 * the API refuses the list, so the section is not drawn.
 */
export function OwnerFaqsSection({
  owner,
  hostPermission,
  readOnly = false,
}: OwnerFaqsSectionProps): JSX.Element | null {
  const mayEdit = useCan({ anyOf: ['faqs.manage', hostPermission] });
  return mayEdit ? <OwnerFaqs owner={owner} readOnly={readOnly} /> : null;
}

const SCOPE_WORDS = { GAME: 'game', CATEGORY: 'category' } as const;

function OwnerFaqs({ owner, readOnly }: { owner: FaqOwner; readOnly: boolean }): JSX.Element {
  const filter = owner.scope === 'GAME' ? { gameId: owner.id } : { categoryId: owner.id };
  const groups = useFaqGroups({ page: 1, pageSize: 100, ...filter });
  const heading = useRef<HTMLHeadingElement>(null);
  const list = groups.data?.data ?? [];
  const { openNew, actionsFor, dialogs } = useFaqGroupDialogs({
    groups: list,
    fallbackFocusTo: heading,
    owner,
  });
  const word = SCOPE_WORDS[owner.scope];

  return (
    <section
      aria-labelledby="owner-faqs-title"
      className="flex flex-col gap-4 rounded-lg border border-line bg-surf p-5"
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2
            id="owner-faqs-title"
            ref={heading}
            tabIndex={-1}
            className="text-title-small outline-none"
          >
            FAQs
          </h2>
          <p className="text-body-sm text-mute">
            Questions and answers on the {word}’s page. Each change saves at once, apart from the
            form above.
          </p>
        </div>
        {readOnly ? null : (
          <Button
            type="button"
            variant="soft"
            disabled={!groups.isSuccess}
            onClick={(event) => {
              openNew(event.currentTarget);
            }}
          >
            <Plus aria-hidden="true" />
            Add an FAQ group
          </Button>
        )}
      </div>
      {groups.isPending ? (
        <LoadingRegion label="Loading the FAQs">
          <Skeleton aria-hidden="true" className="h-32" />
        </LoadingRegion>
      ) : null}
      {groups.isError ? (
        <LoadErrorState
          subject={`the FAQs of this ${word}`}
          error={groups.error}
          onRetry={() => {
            void groups.refetch();
          }}
        />
      ) : null}
      {groups.isSuccess && list.length === 0 ? (
        <p className="text-body-sm text-mute">This {word} has no FAQs yet. Its page shows none.</p>
      ) : null}
      {list.map((group) => (
        <FaqGroupCard
          key={group.id}
          group={group}
          readOnly={readOnly}
          headingLevel="h3"
          {...(readOnly ? {} : { actions: actionsFor(group) })}
        />
      ))}
      {dialogs}
    </section>
  );
}
