import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { attributeOf } from '@/test/dom-text';

import { BuildLog } from './build-log';

describe('the build log', () => {
  it('shows each line with its time, stage and message, in order', () => {
    render(
      <BuildLog
        entries={[
          { stage: 'DOWNLOAD', at: '2026-12-10T10:01:02.000Z', message: 'Upload fetched.' },
          { stage: 'MALWARE_SCAN', at: '2026-12-10T10:01:09.000Z', message: 'No malware found.' },
          { stage: null, at: '2026-12-10T10:05:00.000Z', message: 'Build ready.' },
        ]}
      />,
    );
    const lines = within(screen.getByRole('list', { name: 'Processing log' })).getAllByRole(
      'listitem',
    );
    expect(lines.map((line) => line.textContent)).toEqual([
      '10 Dec 2026, 10:01:02Fetching the uploadUpload fetched.',
      '10 Dec 2026, 10:01:09Scanning for malwareNo malware found.',
      '10 Dec 2026, 10:05:00—Build ready.',
    ]);
    expect(attributeOf(lines[0]?.querySelector('time'), 'datetime')).toBe(
      '2026-12-10T10:01:02.000Z',
    );
  });

  it('keeps two lines written at the same moment', () => {
    render(
      <BuildLog
        entries={[
          { stage: 'STORE', at: '2026-12-10T10:01:02.000Z', message: 'Stored 10 files.' },
          { stage: 'STORE', at: '2026-12-10T10:01:02.000Z', message: 'Stored 20 files.' },
        ]}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('says when nothing has been logged', () => {
    render(<BuildLog entries={[]} />);
    expect(screen.getByText('Nothing has been logged yet.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
