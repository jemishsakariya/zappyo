import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import GalleryPage from './page';

const env = vi.hoisted(() => ({ galleryEnabled: false }));
vi.mock('@/lib/env', () => ({ getEnv: () => env }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

beforeEach(() => {
  env.galleryEnabled = false;
});

describe('the building-blocks gallery', () => {
  it('answers 404 unless ADMIN_ENABLE_GALLERY is true', () => {
    expect(() => GalleryPage()).toThrow('NEXT_NOT_FOUND');
  });

  it('shows every block when it is enabled', () => {
    env.galleryEnabled = true;
    render(GalleryPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Building blocks' })).toBeDefined();
    for (const section of [
      'Toasts',
      'Confirm dialog',
      'Empty states',
      'Error state',
      'Status badges',
      'Skeletons',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name: section })).toBeDefined();
    }
  });
});
