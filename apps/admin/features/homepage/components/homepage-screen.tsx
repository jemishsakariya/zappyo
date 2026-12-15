'use client';

import {
  HOMEPAGE_MAX_SECTIONS,
  type AdminHomepageSection,
  type HomepageSectionTypeInfo,
} from '@zappyo/validation';
import { LayoutList, Plus } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';

import { Button, EmptyState, Skeleton } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { SortableList } from '@/components/sortable';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import {
  useDeleteSection,
  useHomepageSections,
  useReorderSections,
  useSectionTypes,
  useUpdateSection,
} from '../api/homepage.queries';

import { HomepageSectionDialog } from './homepage-section-dialog';
import { HomepageSectionRow } from './homepage-section-row';

const NO_SECTIONS: readonly AdminHomepageSection[] = [];
const NO_TYPES: readonly HomepageSectionTypeInfo[] = [];

/** The open dialog: a new section, editing one, or the delete question, and the button that opened it. */
type OpenDialog =
  | { kind: 'new'; opener: HTMLElement | null }
  | { kind: 'edit' | 'delete'; sectionId: string; opener: HTMLElement | null };

/** The button that opens the empty dialog, in the page header and in the empty state. */
function NewSectionButton({
  disabled,
  onOpen,
}: {
  disabled: boolean;
  onOpen: (opener: HTMLElement) => void;
}): JSX.Element {
  return (
    <Button
      variant="accent"
      disabled={disabled}
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
    >
      <Plus aria-hidden="true" />
      New section
    </Button>
  );
}

/** The list while it loads. */
function SectionListSkeleton(): JSX.Element {
  return (
    <LoadingRegion label="Loading the homepage sections">
      <div aria-hidden="true" className="flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map((index) => (
          <Skeleton key={index} className="h-16" />
        ))}
      </div>
    </LoadingRegion>
  );
}

/**
 * `/homepage` (P3-AD-02; kyp/adminpanel/screens.md): the homepage's sections in their public order. Drag a
 * row, or use its menu, to move it; the switch shows or hides it; each change saves at once. Adding and
 * editing happen in a dialog (P3-AD-03).
 */
export function HomepageScreen(): JSX.Element {
  const sections = useHomepageSections();
  const types = useSectionTypes();
  const saveOrder = useReorderSections();
  const update = useUpdateSection();
  const remove = useDeleteSection();
  const [open, setOpen] = useState<OpenDialog | null>(null);
  // Counts the reloads after a stale save: a new count opens the edit dialog afresh on the latest section.
  const [reloads, setReloads] = useState(0);
  // Focus goes to the heading after a delete, as the row it came from is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  const list = sections.data ?? NO_SECTIONS;
  const typeList = types.data ?? NO_TYPES;
  const isFull = list.length >= HOMEPAGE_MAX_SECTIONS;
  // Read from the list as it is now, so the dialogs show what another admin changed meanwhile.
  const chosen =
    open === null || open.kind === 'new'
      ? undefined
      : list.find((section) => section.id === open.sectionId);

  function openNew(opener: HTMLElement): void {
    setOpen({ kind: 'new', opener });
  }

  function close(): void {
    setOpen(null);
  }

  function toggleVisible(section: AdminHomepageSection): void {
    const isVisible = !section.isVisible;
    update.mutate(
      { sectionId: section.id, body: { isVisible, updatedAt: section.updatedAt } },
      {
        onSuccess: () => {
          toast.success(
            `${section.title} is ${isVisible ? 'shown on' : 'hidden from'} the homepage. ${WEBSITE_UPDATE_NOTE}`,
          );
        },
        onError: (error) => {
          toast.error(error, `${section.title} could not be changed. Please try again.`);
        },
      },
    );
  }

  const isLoaded = sections.isSuccess && types.isSuccess;
  const loadError = sections.error ?? types.error;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Homepage"
        headingRef={heading}
        description="The sections of the website's homepage, top to bottom. Drag a section, or use its menu, to move it. Each change saves at once."
        actions={<NewSectionButton disabled={!isLoaded || isFull} onOpen={openNew} />}
      />
      {sections.isPending || types.isPending ? <SectionListSkeleton /> : null}
      {loadError === null ? null : (
        <LoadErrorState
          subject="the homepage sections"
          error={loadError}
          onRetry={() => {
            void sections.refetch();
            void types.refetch();
          }}
        />
      )}
      {isLoaded && list.length === 0 ? (
        <EmptyState
          icon={<LayoutList />}
          title="The homepage has no sections"
          description="Visitors see an empty homepage. Add the first section."
          action={<NewSectionButton disabled={false} onOpen={openNew} />}
        />
      ) : null}
      {isLoaded && list.length > 0 ? (
        <>
          {isFull ? (
            <p className="text-body-sm text-mute">
              The homepage holds at most {HOMEPAGE_MAX_SECTIONS} sections. Delete one to add
              another.
            </p>
          ) : null}
          <SortableList
            label="Homepage sections"
            items={list}
            getId={(section) => section.id}
            getLabel={(section) => section.title}
            onReorder={saveOrder}
            disabled={update.isPending}
            renderItem={(section, controls) => (
              <HomepageSectionRow
                section={section}
                info={typeList.find((info) => info.type === section.type)}
                controls={controls}
                disabled={update.isPending}
                onToggleVisible={toggleVisible}
                onEdit={(item, opener) => {
                  setOpen({ kind: 'edit', sectionId: item.id, opener });
                }}
                onDelete={(item, opener) => {
                  setOpen({ kind: 'delete', sectionId: item.id, opener });
                }}
              />
            )}
          />
        </>
      ) : null}
      {open?.kind === 'new' ? (
        <HomepageSectionDialog
          section={null}
          types={typeList}
          onClose={close}
          onStale={async () => {
            await sections.refetch();
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'edit' && chosen !== undefined ? (
        <HomepageSectionDialog
          key={reloads}
          section={chosen}
          types={typeList}
          onClose={close}
          onStale={async () => {
            await sections.refetch();
            setReloads((count) => count + 1);
          }}
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
        />
      ) : null}
      {open?.kind === 'delete' && chosen !== undefined ? (
        <ConfirmDialog
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              close();
            }
          }}
          title={`Delete "${chosen.title}"?`}
          description="It disappears from the homepage, with its settings and chosen games. This cannot be undone."
          confirmLabel="Delete section"
          tone="danger"
          returnFocusTo={{ current: open.opener }}
          fallbackFocusTo={heading}
          onConfirm={async () => {
            await remove.mutateAsync(chosen.id);
            toast.success(`${chosen.title} deleted. ${WEBSITE_UPDATE_NOTE}`);
          }}
        />
      ) : null}
    </div>
  );
}
