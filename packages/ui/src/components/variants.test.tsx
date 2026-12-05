import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Badge } from './badge.js';
import { Button } from './button.js';
import { Chip } from './chip.js';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { errorId, Field } from './field.js';
import { IconButton } from './icon-button.js';
import { Input } from './input.js';
import { KeyCap } from './key-cap.js';
import { Select } from './select.js';
import { Skeleton } from './skeleton.js';
import { TagPill } from './tag-pill.js';
import { Textarea } from './textarea.js';

describe('Button', () => {
  it.each([
    ['solid', 'bg-ink'],
    ['soft', 'bg-surf2'],
    ['accent', 'bg-acc-fill'],
    ['warm', 'bg-acc2'],
    ['danger', 'bg-danger'],
  ] as const)('renders the %s look', (variant, expectedClass) => {
    render(<Button variant={variant}>Go</Button>);
    const button = screen.getByRole('button', { name: 'Go' });
    expect(button.classList.contains(expectedClass)).toBe(true);
    expect(button.getAttribute('type')).toBe('button');
  });

  it.each([
    ['play', 'h-13.5'],
    ['xl', 'h-11'],
    ['lg', 'h-10.5'],
    ['md', 'h-10'],
    ['action', 'h-9.5'],
    ['chip', 'h-8.5'],
    ['sm', 'h-8'],
  ] as const)('renders the %s size', (size, expectedClass) => {
    render(<Button size={size}>Go</Button>);
    expect(screen.getByRole('button').classList.contains(expectedClass)).toBe(true);
  });

  it('gives a link the button look with asChild', () => {
    render(
      <Button asChild variant="accent">
        <a href="/games">Browse all games</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Browse all games' });
    expect(link.getAttribute('href')).toBe('/games');
    expect(link.classList.contains('bg-acc-fill')).toBe(true);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('IconButton', () => {
  it('is named by its aria-label and can be round', () => {
    render(
      <IconButton aria-label="Toggle menu" shape="round">
        <svg />
      </IconButton>,
    );
    const button = screen.getByRole('button', { name: 'Toggle menu' });
    expect(button.classList.contains('rounded-pill')).toBe(true);
  });
});

describe('Badge', () => {
  it.each([
    ['new', 'New', 'bg-new-bg'],
    ['hot', 'Hot', 'bg-acc2'],
    ['top', 'Top', 'bg-acc3'],
  ] as const)('renders %s', (kind, text, expectedClass) => {
    render(<Badge kind={kind} />);
    const badge = screen.getByText(text);
    expect(badge.classList.contains(expectedClass)).toBe(true);
    expect(badge.classList.contains('uppercase')).toBe(true);
  });
});

describe('Chip and TagPill', () => {
  it('Chip is a link with an optional category dot', () => {
    const { container } = render(
      <Chip href="/category/puzzle" hue={200}>
        Puzzle
      </Chip>,
    );
    expect(screen.getByRole('link', { name: 'Puzzle' }).getAttribute('href')).toBe(
      '/category/puzzle',
    );
    const dot = container.querySelector('.bg-swatch');
    expect(dot?.getAttribute('style')).toContain('--hue: 200');
  });

  it('TagPill shows "# tag", and the category pill shows the name on its tint', () => {
    render(
      <>
        <TagPill href="/tag/retro" label="retro" />
        <TagPill href="/category/puzzle" label="Puzzle" surface="category" hue={200} />
      </>,
    );
    expect(screen.getByRole('link', { name: '# retro' }).getAttribute('href')).toBe('/tag/retro');
    const category = screen.getByRole('link', { name: 'Puzzle' });
    expect(category.classList.contains('bg-tint')).toBe(true);
  });
});

describe('form fields', () => {
  it('Field labels its control and shows the error instead of the hint', () => {
    render(
      <Field htmlFor="email" label="Email" hint="We never share it." error="Enter a valid email.">
        <Input id="email" aria-invalid aria-describedby={errorId('email')} />
      </Field>,
    );
    const input = screen.getByLabelText('Email');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.classList.contains('aria-invalid:border-danger')).toBe(true);
    expect(screen.getByText('Enter a valid email.').id).toBe(errorId('email'));
    expect(screen.queryByText('We never share it.')).toBeNull();
  });

  it('Field shows the hint when there is no error', () => {
    render(
      <Field htmlFor="name" label="Name" hint="As shown on the site.">
        <Input id="name" />
      </Field>,
    );
    expect(screen.getByText('As shown on the site.')).toBeDefined();
  });

  it('Textarea and Select render native controls', () => {
    render(
      <>
        <Textarea aria-label="Message" />
        <Select aria-label="Reason" defaultValue="bug">
          <option value="bug">Game does not load</option>
          <option value="other">Something else</option>
        </Select>
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Message' }).tagName).toBe('TEXTAREA');
    expect(screen.getByRole('combobox', { name: 'Reason' }).tagName).toBe('SELECT');
  });
});

describe('states', () => {
  it('Skeleton is hidden from screen readers and stops pulsing under reduced motion', () => {
    const { container } = render(<Skeleton className="aspect-square rounded-xl" />);
    const block = container.firstElementChild;
    expect(block?.getAttribute('aria-hidden')).toBe('true');
    expect(block?.classList.contains('motion-safe:animate-pulse')).toBe(true);
  });

  it('EmptyState shows its title, help and action', () => {
    render(
      <EmptyState
        title="No favorites yet"
        description="Tap the heart on any game page to save it here."
        action={<a href="/games">Browse all games</a>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'No favorites yet' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Browse all games' })).toBeDefined();
  });

  it('ErrorState is an alert with a working Try again button', () => {
    let retries = 0;
    render(
      <ErrorState
        title="We could not load these games"
        description="Check your connection and try again."
        onRetry={() => {
          retries += 1;
        }}
      />,
    );
    expect(screen.getByRole('alert')).toBeDefined();
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(retries).toBe(1);
  });

  it('ErrorState shows the request id in small text, and an icon hidden from screen readers', () => {
    const { container } = render(
      <ErrorState
        title="We could not load the games"
        description="Try again."
        requestId="req-42"
        icon={<svg data-testid="icon" />}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('Request id: req-42');
    expect(screen.getByTestId('icon').parentElement?.getAttribute('aria-hidden')).toBe('true');
    expect(container.textContent).not.toContain('null');
  });

  it('ErrorState shows no request id line when there is none', () => {
    render(<ErrorState title="Failed" description="Try again." requestId={null} />);
    expect(screen.getByRole('alert').textContent).not.toContain('Request id');
  });

  it('state blocks use an h2 inside a page and an h1 when they are the whole page', () => {
    const { unmount } = render(<EmptyState title="Nothing here" description="Try later." />);
    expect(screen.getByRole('heading', { level: 2, name: 'Nothing here' })).toBeDefined();
    unmount();
    render(<ErrorState title="Something went wrong" description="Try again." titleLevel={1} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeDefined();
  });

  it('KeyCap shows the key and what it does', () => {
    render(<KeyCap keys="Space" action="Jump" />);
    expect(screen.getByText('Space').tagName).toBe('KBD');
    expect(screen.getByText('Jump')).toBeDefined();
  });
});
