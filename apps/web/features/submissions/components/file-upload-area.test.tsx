import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { SubmissionUploads, UploadEntry } from '../hooks/use-submission-uploads';
import type { FileLimits } from '../lib/file-checks';
import { FileUploadArea } from './file-upload-area';
import { UploadRow } from './upload-row';

const MIB = 1024 * 1024;
const LIMITS: FileLimits = {
  maxZipBytes: 2 * MIB,
  maxImageBytes: MIB,
  maxScreenshots: 2,
  imageMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
};

function uploadsWith(entries: UploadEntry[] = []): SubmissionUploads {
  return {
    entries,
    isBusy: false,
    add: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
    remove: vi.fn(() => Promise.resolve()),
  };
}

function entry(change: Partial<UploadEntry> = {}): UploadEntry {
  return {
    key: 'k1',
    role: 'GAME_ZIP',
    fileName: 'game.zip',
    sizeBytes: 1000,
    stage: 'sending',
    sentBytes: 250,
    message: null,
    fileId: null,
    ...change,
  };
}

function sized(name: string, bytes: number, type = ''): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
}

// `applyAccept: false`: the browser's own filter is a hint; the area checks every file itself.
function setup() {
  return userEvent.setup({ applyAccept: false });
}

describe('FileUploadArea', () => {
  it('shows the rules from the settings and a labelled file chooser', () => {
    render(
      <FileUploadArea
        fileRole="GAME_ZIP"
        title="Game ZIP file"
        chooseLabel="Choose a ZIP file"
        isRequired
        limits={LIMITS}
        uploads={uploadsWith()}
        headingLevel="h3"
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Game ZIP file' })).toBeTruthy();
    expect(screen.getByText('A .zip file of the game’s web build, up to 2 MB.')).toBeTruthy();
    const input = screen.getByLabelText('Choose a ZIP file');
    expect(input.getAttribute('accept')).toBe('.zip,application/zip');
    expect(input.hasAttribute('multiple')).toBe(false);
  });

  it('sends a file that passes the checks', async () => {
    const user = setup();
    const uploads = uploadsWith();
    render(
      <FileUploadArea
        fileRole="GAME_ZIP"
        title="Game ZIP file"
        chooseLabel="Choose a ZIP file"
        isRequired
        limits={LIMITS}
        uploads={uploads}
        headingLevel="h3"
      />,
    );
    const zip = sized('game.zip', MIB);
    await user.upload(screen.getByLabelText('Choose a ZIP file'), zip);
    expect(uploads.add).toHaveBeenCalledWith('GAME_ZIP', zip);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('refuses a file over the limit and one of the wrong type, before anything is sent', async () => {
    const user = setup();
    const uploads = uploadsWith();
    render(
      <FileUploadArea
        fileRole="ICON"
        title="Icon"
        chooseLabel="Choose an icon"
        isRequired
        limits={LIMITS}
        uploads={uploads}
        headingLevel="h3"
      />,
    );
    await user.upload(
      screen.getByLabelText('Choose an icon'),
      sized('big.png', 2 * MIB, 'image/png'),
    );
    expect(screen.getByRole('alert').textContent).toBe(
      '“big.png” is 2 MB. Images can be up to 1 MB.',
    );
    await user.upload(screen.getByLabelText('Choose an icon'), sized('icon.gif', 10, 'image/gif'));
    expect(screen.getByRole('alert').textContent).toBe(
      '“icon.gif” is not a PNG, JPEG or WebP image.',
    );
    expect(uploads.add).not.toHaveBeenCalled();
  });

  it('takes several screenshots, up to the limit', async () => {
    const user = setup();
    const uploads = uploadsWith([
      entry({ key: 's1', role: 'SCREENSHOT', fileName: 'a.png', stage: 'done', fileId: 'f1' }),
    ]);
    render(
      <FileUploadArea
        fileRole="SCREENSHOT"
        title="Screenshots"
        chooseLabel="Choose screenshots"
        isRequired={false}
        limits={LIMITS}
        uploads={uploads}
        headingLevel="h4"
      />,
    );
    expect(screen.getByRole('heading', { level: 4, name: 'Screenshots (optional)' })).toBeTruthy();
    await user.upload(screen.getByLabelText('Choose screenshots'), [
      sized('b.png', 10, 'image/png'),
      sized('c.png', 10, 'image/png'),
    ]);
    expect(screen.getByRole('alert').textContent).toBe(
      'You can add 1 more screenshot (at most 2).',
    );
    expect(uploads.add).not.toHaveBeenCalled();

    await user.upload(screen.getByLabelText('Choose screenshots'), sized('b.png', 10, 'image/png'));
    expect(uploads.add).toHaveBeenCalledTimes(1);
  });

  it('lists the files of its role with their actions', async () => {
    const user = setup();
    const uploads = uploadsWith([
      entry(),
      entry({ key: 'k2', role: 'ICON', fileName: 'icon.png' }),
    ]);
    render(
      <FileUploadArea
        fileRole="GAME_ZIP"
        title="Game ZIP file"
        chooseLabel="Choose a ZIP file"
        isRequired
        limits={LIMITS}
        uploads={uploads}
        headingLevel="h3"
      />,
    );
    const list = screen.getByRole('list', { name: 'Game ZIP file uploads' });
    expect(list.querySelectorAll('li')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Pause the upload of game.zip' }));
    expect(uploads.pause).toHaveBeenCalledWith('k1');
    await user.click(screen.getByRole('button', { name: 'Cancel the upload of game.zip' }));
    expect(uploads.cancel).toHaveBeenCalledWith('k1');
  });
});

describe('UploadRow', () => {
  const actions = {
    onPause: vi.fn(),
    onResume: vi.fn(),
    onCancel: vi.fn(),
    onRetry: vi.fn(),
    onRemove: vi.fn(),
  };

  function renderRow(change: Partial<UploadEntry>) {
    return render(
      <ul>
        <UploadRow entry={entry(change)} {...actions} />
      </ul>,
    );
  }

  function buttonNames(): string[] {
    return screen.getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? '');
  }

  it('shows the progress of a file on its way, with Pause and Cancel', () => {
    renderRow({});
    const bar = screen.getByRole('progressbar', { name: 'Upload of game.zip' });
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(screen.getByRole('status').textContent).toBe('Uploading… 25%');
    expect(buttonNames()).toEqual([
      'Pause the upload of game.zip',
      'Cancel the upload of game.zip',
    ]);
  });

  it('offers Resume when paused or waiting for the connection', () => {
    const { unmount } = renderRow({ stage: 'paused' });
    expect(screen.getByRole('status').textContent).toBe('Paused at 25%.');
    expect(buttonNames()).toEqual([
      'Resume the upload of game.zip',
      'Cancel the upload of game.zip',
    ]);
    unmount();
    renderRow({ stage: 'reconnecting' });
    expect(screen.getByRole('status').textContent).toBe(
      'The connection dropped. The upload carries on by itself when it is back.',
    );
  });

  it('announces a failure with Try again and Remove', async () => {
    const user = userEvent.setup();
    renderRow({ stage: 'failed', message: 'The file could not be sent.' });
    expect(screen.getByRole('alert').textContent).toBe('The file could not be sent.');
    expect(screen.queryByRole('progressbar')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again to upload game.zip' }));
    expect(actions.onRetry).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Remove game.zip' }));
    expect(actions.onRemove).toHaveBeenCalledTimes(1);
  });

  it('shows an uploaded file with its size and Remove only', () => {
    renderRow({ stage: 'done', sizeBytes: 2048 });
    expect(screen.getByText('2 KB')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Uploaded.');
    expect(buttonNames()).toEqual(['Remove game.zip']);
  });
});
