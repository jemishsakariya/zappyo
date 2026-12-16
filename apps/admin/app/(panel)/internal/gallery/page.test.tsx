import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PanelConfigProvider } from '@/components/providers/panel-config';
import { TEST_PANEL_CONFIG } from '@/test/admin-users-samples';

import GalleryPage from './page';

const env = vi.hoisted(() => ({ galleryEnabled: false }));
vi.mock('@/lib/env', () => ({ getEnv: () => env }));
vi.mock('next/navigation', async () => ({
  ...(await import('@/test/memory-router')),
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
    render(
      <PanelConfigProvider config={TEST_PANEL_CONFIG}>
        <QueryClientProvider client={new QueryClient()}>{GalleryPage()}</QueryClientProvider>
      </PanelConfigProvider>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Building blocks' })).toBeDefined();
    for (const section of [
      'Toasts',
      'Confirm dialog',
      'Empty states',
      'Error state',
      'Status badges',
      'Data table',
      'Form',
      'Drag and drop',
      'Image upload',
      'Media picker',
      'Rich text',
      'Notes and status history',
      'Skeletons',
    ]) {
      expect(screen.getByRole('heading', { level: 2, name: section })).toBeDefined();
    }
  });
});
