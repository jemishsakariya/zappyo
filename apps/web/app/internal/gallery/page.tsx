import { Heart, Menu, Sun } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX, ReactNode } from 'react';

import {
  Badge,
  Breadcrumb,
  Button,
  Chip,
  EmptyState,
  FaqItem,
  Field,
  IconButton,
  Input,
  KeyCap,
  Pagination,
  Select,
  Skeleton,
  SortSwitch,
  TagPill,
  Textarea,
  errorId,
} from '@zappyo/ui';

import { ThemeToggle } from '@/features/theme';
import { getConfig } from '@/lib/config';
import { routes } from '@/lib/routes';

import { InteractiveDemos } from './_parts/interactive-demos';

/*
 * The component gallery (P1-FE-05, kyp/frontend/testing.md section 6): every shared component in every
 * state, for review and for the screenshot tests. It answers only when WEB_ENABLE_GALLERY is true, which is
 * never the case in production. Hrefs here are examples.
 */

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Component gallery · Zappyo',
  robots: { index: false, follow: false },
};

const SORT_OPTIONS = [
  { value: 'popular', label: 'Popular', href: routes.games({ sort: 'popular' }) },
  { value: 'new', label: 'Newest', href: routes.games({ sort: 'new' }) },
  { value: 'rated', label: 'Top rated', href: routes.games({ sort: 'rated' }) },
];

const BUTTON_VARIANTS = ['solid', 'soft', 'accent', 'warm'] as const;
const BUTTON_SIZES = ['play', 'xl', 'lg', 'md', 'action', 'chip', 'sm'] as const;

const TYPE_STYLES = [
  'text-display-list',
  'text-display-hero',
  'text-display-game',
  'text-title-intro',
  'text-title-section',
  'text-title-empty',
  'text-title-card',
  'text-title-small',
  'text-body-lg',
  'text-body',
  'text-body-sm',
  'text-meta',
  'text-meta-sm',
] as const;

function pageHref(page: number): string {
  return routes.games({ page });
}

type GallerySectionProps = {
  title: string;
  children: ReactNode;
};

function GallerySection({ title, children }: GallerySectionProps): JSX.Element {
  return (
    <section className="flex flex-col gap-3.5 border-t border-line pt-6">
      <h2 className="text-title-section">{title}</h2>
      {children}
    </section>
  );
}

/** `/internal/gallery`. */
export default function GalleryPage(): JSX.Element {
  if (!getConfig().galleryEnabled) {
    notFound();
  }

  return (
    <main className="mx-auto flex max-w-350 flex-col gap-10 px-[clamp(14px,2.5vw,32px)] py-6">
      <header className="flex flex-col gap-2">
        <p className="label-mono text-mute">Development only</p>
        <h1 className="text-display-list">Component gallery</h1>
        <p className="text-body text-mute">
          Every shared component from <code className="font-mono">@zappyo/ui</code> in every state.
          See <a href="#type">the type scale</a> first.
        </p>
      </header>

      <GallerySection title="Type scale">
        <div id="type" className="flex flex-col gap-2">
          {TYPE_STYLES.map((style) => (
            <p key={style} className={style}>
              {style.replace('text-', '')} — Play free games
            </p>
          ))}
          <p className="label-mono text-mute">label-mono — Categories</p>
          <p className="label-mono-xs text-mute">label-mono-xs — Advertisement</p>
        </div>
      </GallerySection>

      <GallerySection title="Buttons">
        {BUTTON_VARIANTS.map((variant) => (
          <div key={variant} className="flex flex-wrap items-center gap-3">
            {BUTTON_SIZES.map((size) => (
              <Button key={size} variant={variant} size={size}>
                {variant} {size}
              </Button>
            ))}
            <Button variant={variant} disabled>
              disabled
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <IconButton aria-label="Toggle menu">
            <Menu />
          </IconButton>
          <IconButton aria-label="Favorites" shape="round">
            <Heart className="text-acc" />
          </IconButton>
          <IconButton aria-label="Switch theme" size="action">
            <Sun />
          </IconButton>
          <IconButton aria-label="Menu, solid" variant="solid">
            <Menu />
          </IconButton>
          <ThemeToggle />
        </div>
      </GallerySection>

      <GallerySection title="Badges, chips and tags">
        <div className="flex flex-wrap items-center gap-2">
          <Badge kind="new" />
          <Badge kind="hot" />
          <Badge kind="top" />
          <Badge kind="new" size="lg" />
          <Badge kind="hot" size="lg" />
          <Badge kind="top" size="lg" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip href={routes.category('puzzle')} hue={200} linkComponent={Link}>
            Puzzle
          </Chip>
          <Chip href={routes.category('racing')} hue={30} linkComponent={Link}>
            Racing
          </Chip>
          <Chip href={routes.games()} linkComponent={Link}>
            All games
          </Chip>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TagPill href={routes.tag('retro')} label="retro" linkComponent={Link} />
          <TagPill
            href={routes.tag('two-player')}
            label="two-player"
            surface="page"
            linkComponent={Link}
          />
          <TagPill
            href={routes.category('puzzle')}
            label="Puzzle"
            surface="category"
            hue={200}
            linkComponent={Link}
          />
        </div>
      </GallerySection>

      <GallerySection title="Form fields">
        <div className="grid max-w-180 grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
          <Field htmlFor="gallery-name" label="Game title" hint="As players will see it.">
            <Input id="gallery-name" placeholder="Block Drop" />
          </Field>
          <Field htmlFor="gallery-email" label="Email" error="Enter a valid email address.">
            <Input
              id="gallery-email"
              type="email"
              defaultValue="player@"
              aria-invalid
              aria-describedby={errorId('gallery-email')}
            />
          </Field>
          <Field htmlFor="gallery-disabled" label="Disabled">
            <Input id="gallery-disabled" disabled defaultValue="Cannot change" />
          </Field>
          <Field htmlFor="gallery-reason" label="Reason">
            <Select id="gallery-reason" defaultValue="load">
              <option value="load">The game does not load</option>
              <option value="broken">The game is broken</option>
              <option value="other">Something else</option>
            </Select>
          </Field>
          <Field htmlFor="gallery-message" label="Message" hint="At least 10 characters.">
            <Textarea id="gallery-message" placeholder="Tell us more" />
          </Field>
        </div>
      </GallerySection>

      <GallerySection title="Navigation">
        <Breadcrumb
          linkComponent={Link}
          items={[
            { label: 'Home', href: routes.home() },
            { label: 'Puzzle', href: routes.category('puzzle') },
            { label: 'Block Drop' },
          ]}
        />
        <SortSwitch options={SORT_OPTIONS} currentValue="popular" linkComponent={Link} />
        <Pagination
          currentPage={1}
          totalPages={5}
          hrefForPage={pageHref}
          label="Pagination, first of 5"
          linkComponent={Link}
        />
        <Pagination
          currentPage={10}
          totalPages={20}
          hrefForPage={pageHref}
          label="Pagination, middle of 20"
          linkComponent={Link}
        />
        <Pagination
          currentPage={20}
          totalPages={20}
          hrefForPage={pageHref}
          label="Pagination, last of 20"
          linkComponent={Link}
        />
      </GallerySection>

      <GallerySection title="Content">
        <div className="flex max-w-180 flex-col gap-2">
          <FaqItem
            question="Is every game free?"
            answer="Yes. Every game on Zappyo is free to play."
          />
          <FaqItem
            question="Do I need an account?"
            answer="No. Favorites and recently played games are kept on your device."
            defaultOpen
          />
        </div>
        <div className="flex flex-col gap-2">
          <KeyCap keys="Arrow keys" action="Move" />
          <KeyCap keys="Space" action="Jump" />
        </div>
      </GallerySection>

      <GallerySection title="Loading, empty and error">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4">
          <Skeleton className="aspect-square rounded-xl" />
          <div className="flex flex-col gap-2">
            <Skeleton className="aspect-4/3 rounded-lg" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
        <EmptyState
          title="No favorites yet"
          description="Tap the heart on any game page to save it here."
          action={
            <Button asChild variant="accent" size="lg">
              <Link href={routes.games()}>Browse all games</Link>
            </Button>
          }
        />
        <InteractiveDemos />
      </GallerySection>
    </main>
  );
}
