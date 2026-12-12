import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminMediaAsset,
  AdminMediaAssetDetail,
  ListMediaQuery,
  MediaAssetSummary,
} from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ImageUploadProps } from '@/components/upload';
import type { ListResult } from '@/services/api-client';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import { sampleMedia, sampleMediaDetail } from '@/test/media-samples';

import { MediaField, summaryOf } from './media-picker';

const api = vi.hoisted(() => ({
  listMedia: vi.fn<(params: ListMediaQuery) => Promise<ListResult<AdminMediaAsset>>>(),
  getMediaAsset: vi.fn<(id: string) => Promise<AdminMediaAssetDetail>>(),
  updateMediaAsset: vi.fn(),
  deleteMediaAsset: vi.fn(),
}));
vi.mock('@/components/media/media.api', () => api);

// The real widget is tested on its own. This stand-in finishes an upload the way the widget does: the
// processed asset is in the query cache before onChange runs.
vi.mock('@/components/upload', async () => {
  const { useQueryClient } = await import('@tanstack/react-query');
  const { mediaKeys } = await import('@/components/media/media.queries');
  const samples = await import('@/test/media-samples');
  return {
    ImageUpload: ({ label, onChange }: ImageUploadProps): JSX.Element => {
      const queryClient = useQueryClient();
      return (
        <button
          type="button"
          onClick={() => {
            queryClient.setQueryData(
              mediaKeys.detail('media-new'),
              samples.sampleMediaDetail({ id: 'media-new', title: 'New', altText: 'A new image' }),
            );
            onChange({
              mediaAssetId: 'media-new',
              url: 'https://assets.example.test/new.webp',
              altText: 'A new image',
            });
          }}
        >
          {label}
        </button>
      );
    },
  };
});

const ROCKET = sampleMedia();
const BOAT = sampleMedia({ id: 'media-2', title: 'Boat', altText: 'A blue boat' });
const changes = vi.fn<(value: MediaAssetSummary | null) => void>();

/** A form field that keeps its value, as a real form does. */
function Field({
  initial = null,
  readOnly,
}: {
  initial?: MediaAssetSummary | null;
  readOnly?: boolean;
}): JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <MediaField
      label="Icon"
      hint="A square image, at least 512 × 512 px."
      value={value}
      readOnly={readOnly}
      kind="IMAGE"
      onChange={(next) => {
        changes(next);
        setValue(next);
      }}
    />
  );
}

function renderField(
  props: { initial?: MediaAssetSummary | null; readOnly?: boolean } = {},
  permissions: Parameters<typeof renderInPanel>[1] = { permissions: ['games.edit'] },
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<Field {...props} />, permissions);
}

beforeEach(() => {
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  changes.mockReset();
  api.listMedia.mockResolvedValue(pageOf([ROCKET, BOAT]));
});

describe('summaryOf', () => {
  it('keeps the fields a form stores of a file', () => {
    expect(summaryOf(sampleMediaDetail())).toEqual({
      id: 'media-1',
      kind: 'IMAGE',
      status: 'READY',
      url: 'https://assets.example.test/media/media-1/1280.webp',
      width: 1280,
      height: 720,
      altText: 'A red rocket',
    });
  });
});

describe('the media field and picker', () => {
  it('shows no image and a Choose button, described by its hint', () => {
    renderField();
    const group = screen.getByRole('group', { name: 'Icon' });
    expect(within(group).getByText('No image chosen.')).toBeDefined();
    expect(within(group).getByRole('button', { name: 'Choose Icon' })).toBeDefined();
    expect(within(group).queryByRole('button', { name: 'Remove Icon' })).toBeNull();
    const hint = within(group).getByText('A square image, at least 512 × 512 px.');
    expect(group.getAttribute('aria-describedby')).toBe(hint.id);
  });

  it('lists ready files of the kind asked, and returns the chosen one', async () => {
    const user = renderField();
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    const picker = await screen.findByRole('dialog', { name: 'Choose icon' });
    const grid = await within(picker).findByRole('list', { name: 'Media files' });
    expect(api.listMedia).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'READY', kind: 'IMAGE', page: 1, pageSize: 24 }),
      expect.anything(),
    );
    const use = within(picker).getByRole('button', { name: 'Use this file' });
    expect(use).toHaveProperty('disabled', true);

    await user.click(within(grid).getByRole('button', { name: 'Choose Boat' }));
    expect(
      within(grid).getByRole('button', { name: 'Choose Boat' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      within(grid).getByRole('button', { name: 'Choose Rocket' }).getAttribute('aria-pressed'),
    ).toBe('false');
    await user.click(use);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(changes).toHaveBeenCalledWith(summaryOf(BOAT));
    const group = screen.getByRole('group', { name: 'Icon' });
    expect(within(group).getByRole('img', { name: 'A blue boat' })).toBeDefined();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(group).getByRole('button', { name: 'Change Icon' }),
      );
    });
  });

  it('keeps the value when the picker is cancelled', async () => {
    const user = renderField();
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    const picker = await screen.findByRole('dialog', { name: 'Choose icon' });
    await user.click(await within(picker).findByRole('button', { name: 'Choose Rocket' }));
    await user.click(within(picker).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(changes).not.toHaveBeenCalled();
    expect(screen.getByText('No image chosen.')).toBeDefined();
  });

  it('starts fresh each time it opens', async () => {
    const user = renderField();
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    let picker = await screen.findByRole('dialog', { name: 'Choose icon' });
    await user.type(within(picker).getByLabelText('Search media'), 'boat');
    await user.click(await within(picker).findByRole('button', { name: 'Choose Rocket' }));
    await user.click(within(picker).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    picker = await screen.findByRole('dialog', { name: 'Choose icon' });
    expect(within(picker).getByLabelText('Search media')).toHaveProperty('value', '');
    expect(within(picker).getByRole('button', { name: 'Use this file' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('offers no upload without media.manage', async () => {
    const user = renderField();
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    const picker = await screen.findByRole('dialog', { name: 'Choose icon' });
    await within(picker).findByRole('list', { name: 'Media files' });
    expect(within(picker).queryByRole('button', { name: 'Upload a new image' })).toBeNull();
  });

  it('chooses a file just uploaded from the picker', async () => {
    const user = renderField({}, { permissions: ['games.edit', 'media.manage'] });
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    const picker = await screen.findByRole('dialog', { name: 'Choose icon' });
    await user.click(within(picker).getByRole('button', { name: 'Upload a new image' }));
    await waitFor(() => {
      expect(api.listMedia).toHaveBeenCalledTimes(2);
    });
    await user.click(within(picker).getByRole('button', { name: 'Use this file' }));
    expect(changes).toHaveBeenCalledWith(expect.objectContaining({ id: 'media-new' }));
  });

  it('says when nobody has uploaded an image yet', async () => {
    api.listMedia.mockResolvedValue(pageOf([]));
    const user = renderField();
    await user.click(screen.getByRole('button', { name: 'Choose Icon' }));
    const picker = await screen.findByRole('dialog', { name: 'Choose icon' });
    expect(await within(picker).findByRole('heading', { name: 'No media yet' })).toBeDefined();
    expect(
      within(picker).getByText('Ask an admin who manages media to upload images.'),
    ).toBeDefined();
  });

  it('removes the image', async () => {
    const user = renderField({ initial: summaryOf(ROCKET) });
    await user.click(screen.getByRole('button', { name: 'Remove Icon' }));
    expect(changes).toHaveBeenCalledWith(null);
    expect(screen.getByText('No image chosen.')).toBeDefined();
  });

  it('shows the image without buttons when read only', () => {
    renderField({ initial: summaryOf(ROCKET), readOnly: true });
    expect(screen.getByRole('img', { name: 'A red rocket' })).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('warns, beside its hint, when the chosen image is smaller than advised', () => {
    const minSize = { width: 512, height: 512 };
    renderInPanel(
      <>
        <MediaField
          label="Icon"
          hint="A square image."
          value={{ ...summaryOf(ROCKET), width: 256, height: 256 }}
          onChange={changes}
          minSize={minSize}
        />
        <MediaField
          label="Big icon"
          value={summaryOf(ROCKET)}
          onChange={changes}
          minSize={minSize}
        />
        <MediaField label="No icon" value={null} onChange={changes} minSize={minSize} />
      </>,
    );
    const group = screen.getByRole('group', { name: 'Icon' });
    const warning = within(group).getByText(
      'This image is 256 × 256 pixels, smaller than advised: it may look blurred.',
    );
    expect(group.getAttribute('aria-describedby')).toBe(
      `${within(group).getByText('A square image.').id} ${warning.id}`,
    );
    // A big enough image, or none, gets no warning. A small one can still be kept: it is advice.
    expect(screen.getAllByText(/smaller than advised/)).toHaveLength(1);
    expect(within(group).getByRole('button', { name: 'Change Icon' })).toBeDefined();
  });

  it('shows the form error and points to it', () => {
    renderInPanel(
      <MediaField label="Icon" value={null} onChange={changes} error="Choose an icon." />,
    );
    const group = screen.getByRole('group', { name: 'Icon' });
    expect(group.getAttribute('aria-describedby')).toBe(
      within(group).getByText('Choose an icon.').id,
    );
  });
});
