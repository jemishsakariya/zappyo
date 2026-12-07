import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MediaAssetSummarySchema, type MediaAssetSummary } from '@zappyo/validation';
import type { JSX } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createQueryClient } from '@/services/query-client';

import { AppForm, useAppForm } from './app-form';
import { MediaFormField } from './media-form-field';

const COVER: MediaAssetSummary = {
  id: '01900000-0000-7000-8000-0000000000aa',
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://assets.example.test/media/aa/512.webp',
  width: 512,
  height: 512,
  altText: 'A red car',
};

/** A form whose image is required, so removing it is an error. */
const CoverSchema = z.object({
  cover: MediaAssetSummarySchema.nullable().refine((cover) => cover !== null, 'Choose a cover.'),
});
type CoverValues = z.input<typeof CoverSchema>;

function CoverForm(): JSX.Element {
  const form = useAppForm(CoverSchema, { cover: COVER });
  return (
    <AppForm form={form} label="Cover" onSave={vi.fn()} savedMessage="Saved">
      <MediaFormField<CoverValues> name="cover" label="Cover" kind="IMAGE" />
    </AppForm>
  );
}

describe('MediaFormField', () => {
  it('shows the chosen file, and a schema error at once when it is removed', async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={createQueryClient()}>
        <CoverForm />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('button', { name: 'Change Cover' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);

    await user.click(screen.getByRole('button', { name: 'Remove Cover' }));
    // Removing counts as leaving the field: the error shows without another step.
    expect(await screen.findByText('Choose a cover.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Choose Cover' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false);
  });
});
