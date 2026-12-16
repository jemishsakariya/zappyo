'use client';

import { FolderOpen, SearchX } from 'lucide-react';
import { useState, type JSX, type ReactNode } from 'react';

import { Button, EmptyState } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import {
  FormSkeleton,
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { ActiveTag, STATUS_LOOKS, StatusBadge, type StatusKind } from '@/components/status-badge';
import { ApiError } from '@/services/api-error';

import { FormDemo } from './form-demo';
import { ImageUploadDemo } from './image-upload-demo';
import { MediaPickerDemo } from './media-picker-demo';
import { NotesTimelineDemo } from './notes-timeline-demo';
import { RichTextDemo } from './rich-text-demo';
import { SortableDemo } from './sortable-demo';
import { TableDemo } from './table-demo';

/** A failure as the API client would give it, so the request id shows. */
const SAMPLE_ERROR = new ApiError({
  status: 422,
  code: 'BUSINESS_RULE_FAILED',
  message: 'This category still has 12 games. Move them to another category first.',
  requestId: 'req-gallery-0001',
});

function Section({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-title-card">{title}</h2>
      {children}
    </section>
  );
}

const STATUS_KINDS: Array<[StatusKind, string]> = [
  ['game', 'Game'],
  ['build', 'Build'],
  ['submission', 'Submission'],
  ['content', 'Content'],
  ['adminUser', 'Admin user'],
];

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** The interactive part of the gallery. Every action here is make-believe. */
export function GalleryDemos(): JSX.Element {
  const [retries, setRetries] = useState(0);
  const [hidden, setHidden] = useState(false);

  return (
    <div className="flex flex-col gap-10">
      <Section title="Toasts">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => toast.success('Category saved')}>Success toast</Button>
          <Button
            onClick={() =>
              toast.success('Game moved to Trash', {
                action: { label: 'Undo', onAction: () => toast.success('Game restored') },
              })
            }
          >
            Toast with Undo
          </Button>
          <Button onClick={() => toast.error(SAMPLE_ERROR)}>Error toast</Button>
        </div>
      </Section>

      <Section title="Confirm dialog">
        <div className="flex flex-wrap gap-2">
          <ConfirmDialog
            trigger={<Button>Publish game</Button>}
            title="Publish 'Car Racing'?"
            description="It will appear on the website right away."
            confirmLabel="Publish game"
            onConfirm={async () => {
              await wait(400);
              toast.success('Game published');
            }}
          />
          <ConfirmDialog
            trigger={<Button>Hide game</Button>}
            title="Hide 'Car Racing'?"
            description="It will disappear from the website right away. You can show it again later."
            confirmLabel="Hide game"
            tone="danger"
            onConfirm={() => {
              setHidden(true);
              toast.success('Game hidden');
            }}
          />
          <ConfirmDialog
            trigger={<Button>Delete permanently</Button>}
            title="Delete 'Car Racing' for good?"
            description="Its builds, screenshots and stats are deleted. This cannot be undone."
            confirmLabel="Delete game"
            tone="danger"
            typedConfirmation="Car Racing"
            onConfirm={() => {
              toast.success('Game deleted');
            }}
          />
          <ConfirmDialog
            trigger={<Button>Delete category</Button>}
            title="Delete 'Puzzle'?"
            description="The category is removed from the website and the sidebar."
            confirmLabel="Delete category"
            tone="danger"
            onConfirm={async () => {
              await wait(200);
              throw SAMPLE_ERROR;
            }}
          />
        </div>
        <p className="text-body-sm text-mute">
          {hidden ? 'Car Racing is hidden.' : 'Car Racing is on the website.'}
        </p>
      </Section>

      <Section title="Empty states">
        <EmptyState
          icon={<FolderOpen />}
          title="No categories yet"
          description="Create the first category to group your games."
          action={
            <Button variant="accent" size="lg">
              New category
            </Button>
          }
        />
        <EmptyState
          icon={<SearchX />}
          title="No games match these filters"
          description="Try other filters, or clear them to see every game."
          action={
            <Button variant="soft" size="lg">
              Clear filters
            </Button>
          }
        />
      </Section>

      <Section title="Error state">
        <LoadErrorState
          subject="the games"
          error={SAMPLE_ERROR}
          onRetry={() => {
            setRetries((count) => count + 1);
          }}
        />
        <p className="text-body-sm text-mute">Tried again {retries} times.</p>
      </Section>

      <Section title="Status badges">
        <dl className="flex flex-col gap-3">
          {STATUS_KINDS.map(([kind, name]) => (
            <div key={kind} className="flex flex-wrap items-center gap-2">
              <dt className="w-28 text-body-sm text-mute">{name}</dt>
              {Object.keys(STATUS_LOOKS[kind]).map((status) => (
                <dd key={status}>
                  <StatusBadge kind={kind} status={status} />
                </dd>
              ))}
              {kind === 'build' ? (
                <dd>
                  <ActiveTag />
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Data table">
        <TableDemo />
      </Section>

      <Section title="Form">
        <FormDemo />
      </Section>

      <Section title="Drag and drop">
        <SortableDemo />
      </Section>

      <Section title="Image upload">
        <ImageUploadDemo />
      </Section>

      <Section title="Media picker">
        <MediaPickerDemo />
      </Section>

      <Section title="Rich text">
        <RichTextDemo />
      </Section>

      <Section title="Notes and status history">
        <NotesTimelineDemo />
      </Section>

      <Section title="Skeletons">
        <LoadingRegion label="Loading the games">
          <PageHeaderSkeleton />
          <TableSkeleton rows={4} />
        </LoadingRegion>
        <LoadingRegion label="Loading the category">
          <FormSkeleton fields={3} />
        </LoadingRegion>
      </Section>
    </div>
  );
}
