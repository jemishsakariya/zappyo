import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { sampleMedia } from '@/test/media-samples';

import { MediaGrid, mediaName, thumbnailUrl } from './media-grid';

const ROCKET = sampleMedia();
const BOAT = sampleMedia({
  id: 'media-2',
  title: '',
  originalFileName: 'boat.png',
  altText: '',
  width: 640,
  height: 640,
  sizeBytes: 2048,
});
const PENDING = sampleMedia({
  id: 'media-3',
  title: 'Wheel',
  status: 'PROCESSING',
  url: null,
  variants: [],
  width: null,
  height: null,
});

describe('media grid helpers', () => {
  it('shows the narrowest WebP variant, else the full URL', () => {
    expect(thumbnailUrl(ROCKET)).toBe('https://assets.example.test/media/media-1/320.webp');
    expect(thumbnailUrl(sampleMedia({ variants: [] }))).toBe(ROCKET.url);
  });

  it('names a file by its title, else its file name', () => {
    expect(mediaName(ROCKET)).toBe('Rocket');
    expect(mediaName(BOAT)).toBe('boat.png');
    expect(mediaName(sampleMedia({ title: '   ' }))).toBe('rocket.png');
  });
});

describe('MediaGrid', () => {
  it('lists the files as buttons with their size, and the status of one not ready', async () => {
    const opened = vi.fn();
    render(
      <MediaGrid
        label="Media files"
        items={[ROCKET, BOAT, PENDING]}
        onActivate={opened}
        actionLabel={(asset) => `Open ${mediaName(asset)}`}
      />,
    );
    const list = screen.getByRole('list', { name: 'Media files' });
    expect(list.querySelectorAll('li')).toHaveLength(3);
    expect(screen.getByText('1280 × 720 · 300 KB')).toBeDefined();
    expect(screen.getByText('640 × 640 · 2 KB')).toBeDefined();
    expect(screen.getByText('300 KB')).toBeDefined();
    const rocket = screen.getByRole('button', { name: 'Open Rocket' });
    expect(rocket.getAttribute('aria-pressed')).toBeNull();
    expect(rocket.closest('li')?.querySelector('img')?.getAttribute('src')).toContain('/320.webp');
    const wheel = screen.getByRole('button', { name: 'Open Wheel, processing' });
    expect(wheel.closest('li')?.querySelector('img')).toBeNull();
    expect(screen.getByText('Processing')).toBeDefined();

    await userEvent.setup().click(rocket);
    expect(opened).toHaveBeenCalledWith(ROCKET);
  });

  it('marks the chosen file and refuses disabled ones in the picker', async () => {
    const chosen = vi.fn();
    render(
      <MediaGrid
        label="Media files"
        items={[ROCKET, BOAT, PENDING]}
        selectedId="media-2"
        isDisabled={(asset) => asset.status !== 'READY'}
        onActivate={chosen}
        actionLabel={(asset) => `Choose ${mediaName(asset)}`}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Choose boat.png' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByRole('button', { name: 'Choose Rocket' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    const wheel = screen.getByRole('button', { name: 'Choose Wheel, processing' });
    expect(wheel).toHaveProperty('disabled', true);
    await userEvent.setup().click(wheel);
    expect(chosen).not.toHaveBeenCalled();
  });
});
