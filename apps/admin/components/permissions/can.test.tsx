import { render, screen } from '@testing-library/react';
import type { PermissionKey } from '@zappyo/validation';
import { describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '@/components/providers/session-provider';
import { sampleSession } from '@/test/sample-session';

import { Can } from './can';

vi.mock('@/services/api-client', () => ({ apiClient: { setCsrfToken: vi.fn() } }));

function renderWith(permissions: PermissionKey[]): void {
  render(
    <SessionProvider session={sampleSession({ permissions })}>
      <Can permission="games.publish">
        <button type="button">Publish</button>
      </Can>
      <Can permission={{ anyOf: ['games.edit', 'games.create'] }} fallback={<p>Read only</p>}>
        <button type="button">Edit</button>
      </Can>
    </SessionProvider>,
  );
}

describe('Can', () => {
  it('shows what the admin may do', () => {
    renderWith(['games.publish', 'games.edit']);
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDefined();
    expect(screen.queryByText('Read only')).toBeNull();
  });

  it('hides what the admin may not do, or shows the fallback', () => {
    renderWith(['games.view']);
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByText('Read only')).toBeDefined();
  });
});
