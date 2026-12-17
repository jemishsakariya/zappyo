import { screen, within } from '@testing-library/react';
import type { AdminTag, CatalogueRef, ListTagsQuery } from '@zappyo/validation';
import { useState, type JSX } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleTag, tagPage } from '@/test/tag-samples';

import type * as Catalogue from './catalogue';
import { TagInput } from './tag-input';

const calls = vi.hoisted(() => ({
  searchTags: vi.fn<(text: string) => Promise<ListResult<AdminTag>>>(),
}));
vi.mock('./catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  searchTags: calls.searchTags,
}));

/** Puzzle, Puzzle box, Logic, and Pixel 1 to Pixel 12. */
function tags(): AdminTag[] {
  return [
    sampleTag({ id: 'puzzle', name: 'Puzzle' }),
    sampleTag({ id: 'puzzle-box', name: 'Puzzle box' }),
    sampleTag({ id: 'logic', name: 'Logic' }),
    ...Array.from({ length: 12 }, (_, index) =>
      sampleTag({ id: `pixel-${String(index + 1)}`, name: `Pixel ${String(index + 1)}` }),
    ),
  ];
}

/** As the API answers the input's request: by name, eleven at most. */
function answer(text: string): Promise<ListResult<AdminTag>> {
  const query: ListTagsQuery = { page: 1, pageSize: 11, sort: 'name' };
  return Promise.resolve(tagPage(tags(), text === '' ? query : { ...query, q: text }));
}

const PUZZLE: CatalogueRef = { id: 'puzzle', slug: 'puzzle', name: 'Puzzle' };

function Harness({
  initial = [],
  max = 30,
  readOnly,
  onChange,
}: {
  initial?: CatalogueRef[];
  max?: number;
  readOnly?: boolean;
  onChange?: (value: CatalogueRef[]) => void;
}): JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <TagInput
      id="tags"
      label="Tags"
      hint="Words players search by."
      value={value}
      max={max}
      readOnly={readOnly}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

function chosenNames(): string[] {
  const list = screen.queryByRole('list', { name: 'Chosen tags' });
  return list === null
    ? []
    : within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent ?? '');
}

async function matchNames(): Promise<string[]> {
  const list = await screen.findByRole('list', { name: 'Matching tags' });
  return within(list)
    .getAllByRole('button')
    .map((button) => button.textContent ?? '');
}

beforeEach(() => {
  calls.searchTags.mockReset().mockImplementation(answer);
});

describe('TagInput', () => {
  it('finds tags as the admin types, and adds one with a click', async () => {
    const onChange = vi.fn<(value: CatalogueRef[]) => void>();
    const user = renderInPanel(<Harness onChange={onChange} />);
    expect(
      within(screen.getByRole('group', { name: 'Tags' })).getByText('No tag chosen yet.'),
    ).toBeDefined();
    await user.type(screen.getByLabelText('Find a tag to add'), ' puz ');
    await vi.waitFor(() => {
      expect(calls.searchTags).toHaveBeenLastCalledWith('puz', expect.anything());
    });
    // Each keystroke does not send its own request.
    expect(calls.searchTags.mock.calls.map(([text]) => text)).toEqual(['', 'puz']);
    await vi.waitFor(async () => {
      expect(await matchNames()).toEqual(['Puzzle', 'Puzzle box']);
    });

    await user.click(screen.getByRole('button', { name: 'Add Puzzle box' }));
    expect(onChange).toHaveBeenLastCalledWith([
      { id: 'puzzle-box', slug: 'puzzle-box', name: 'Puzzle box' },
    ]);
    expect(chosenNames()).toEqual(['Puzzle box']);
    // A chosen tag is no longer offered.
    expect(await matchNames()).toEqual(['Puzzle']);
  });

  it('removes a chosen tag', async () => {
    const onChange = vi.fn<(value: CatalogueRef[]) => void>();
    const user = renderInPanel(
      <Harness
        initial={[PUZZLE, { id: 'logic', slug: 'logic', name: 'Logic' }]}
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Remove Puzzle' }));
    expect(onChange).toHaveBeenLastCalledWith([{ id: 'logic', slug: 'logic', name: 'Logic' }]);
    expect(chosenNames()).toEqual(['Logic']);
  });

  it('puts focus back on the search after a tag is added or removed, so the keyboard keeps its place', async () => {
    const user = renderInPanel(<Harness initial={[PUZZLE]} />);
    const search = screen.getByLabelText('Find a tag to add');
    await user.type(search, 'logic');
    await user.click(await screen.findByRole('button', { name: 'Add Logic' }));
    expect(document.activeElement).toBe(search);

    await user.click(screen.getByRole('button', { name: 'Remove Puzzle' }));
    expect(document.activeElement).toBe(search);
  });

  it('puts focus on the group when the last tag allowed is added', async () => {
    const user = renderInPanel(<Harness max={1} />);
    await user.type(screen.getByLabelText('Find a tag to add'), 'logic');
    await user.click(await screen.findByRole('button', { name: 'Add Logic' }));
    expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Tags' }));
  });

  it('shows ten matches and says when more match', async () => {
    const user = renderInPanel(<Harness />);
    await user.type(screen.getByLabelText('Find a tag to add'), 'pixel');
    await vi.waitFor(async () => {
      expect(await matchNames()).toHaveLength(10);
    });
    expect(screen.getByText('More tags match. Type more of the name to find one.')).toBeDefined();
    await user.clear(screen.getByLabelText('Find a tag to add'));
    await user.type(screen.getByLabelText('Find a tag to add'), 'logic');
    await vi.waitFor(async () => {
      expect(await matchNames()).toEqual(['Logic']);
    });
    expect(screen.queryByText(/More tags match/)).toBeNull();
  });

  it('keeps the last matches while the next search loads', async () => {
    let finish: (page: ListResult<AdminTag>) => void = () => undefined;
    const user = renderInPanel(<Harness />);
    await vi.waitFor(async () => {
      expect(await matchNames()).toHaveLength(10);
    });
    calls.searchTags.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await user.type(screen.getByLabelText('Find a tag to add'), 'logic');
    await vi.waitFor(() => {
      expect(calls.searchTags).toHaveBeenLastCalledWith('logic', expect.anything());
    });
    expect(await matchNames()).toHaveLength(10);
    finish(await answer('logic'));
    await vi.waitFor(async () => {
      expect(await matchNames()).toEqual(['Logic']);
    });
  });

  it('says when no other tag matches', async () => {
    const user = renderInPanel(<Harness initial={[PUZZLE]} />);
    await user.type(screen.getByLabelText('Find a tag to add'), 'zzz');
    expect(await screen.findByText('No other tag matches.')).toBeDefined();
    expect(screen.queryByRole('list', { name: 'Matching tags' })).toBeNull();
  });

  it('says when the tags could not load', async () => {
    calls.searchTags.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-1' }),
    );
    renderInPanel(<Harness />);
    expect(await screen.findByText('The tags could not load. Type again to retry.')).toBeDefined();
  });

  it('stops offering tags once the most allowed are chosen', () => {
    renderInPanel(
      <Harness max={2} initial={[PUZZLE, { id: 'logic', slug: 'logic', name: 'Logic' }]} />,
    );
    expect(screen.getByText('A game has at most 2 tags. Remove one to add another.')).toBeDefined();
    expect(screen.queryByLabelText('Find a tag to add')).toBeNull();
  });

  it('shows the tags read only, without asking for any', () => {
    renderInPanel(<Harness readOnly initial={[PUZZLE]} />);
    expect(chosenNames()).toEqual(['Puzzle']);
    expect(screen.queryByLabelText('Find a tag to add')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Puzzle' })).toBeNull();
    expect(calls.searchTags).not.toHaveBeenCalled();
  });

  it('is described by its hint', () => {
    renderInPanel(<Harness />);
    expect(screen.getByRole('group', { name: 'Tags' }).getAttribute('aria-describedby')).toBe(
      'tags-hint',
    );
  });
});
