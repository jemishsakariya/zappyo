import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CompletedUpload, UploadLimits } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';
import {
  ConnectionLostError,
  UploadFailedError,
  UploadPausedError,
  type UploadProgress,
} from '@zappyo/upload-client';

import type { BuildSendOptions, ChosenBuild } from './game-build-upload.api';
import { GameBuildUpload, RECONNECT_EVERY_MS } from './game-build-upload';

type ResumeOptions = Omit<BuildSendOptions, 'gameId' | 'onSessionOpened'> & {
  uploadSessionId: string;
};

const api = vi.hoisted(() => ({
  getUploadLimits: vi.fn<() => Promise<UploadLimits>>(),
  sendBuild: vi.fn<(options: BuildSendOptions) => Promise<CompletedUpload>>(),
  resumeBuild: vi.fn<(options: ResumeOptions) => Promise<CompletedUpload>>(),
  deleteUploadSession: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('./image-upload.api', () => ({ getUploadLimits: api.getUploadLimits }));
vi.mock('./game-build-upload.api', () => ({
  sendBuild: api.sendBuild,
  resumeBuild: api.resumeBuild,
  deleteUploadSession: api.deleteUploadSession,
}));

const MB = 1024 * 1024;
const GAME_ID = 'game-1';
const SESSION_ID = 'session-1';
const BUILD_ID = 'build-1';
const LIMITS: UploadLimits = {
  maxArchiveBytes: 500 * MB,
  maxExtractedBytes: 1024 * MB,
  maxFileCount: 5000,
  maxSingleFileBytes: 200 * MB,
  maxMediaBytes: 10 * MB,
};
const RULES = /A \.zip file up to 500 MB/;
const COMPLETED: CompletedUpload = {
  uploadSessionId: SESSION_ID,
  buildId: BUILD_ID,
  mediaAssetId: null,
};

const uploaded = vi.fn<(buildId: string | null) => void>();

const SETTINGS_HREF = '/system/settings/uploads';
const LIMITS_LINK = 'Change the limits in Settings → Game uploads';

/** A file that says it is `size` bytes without holding them. */
function sizedFile(name: string, size: number, relativePath = ''): File {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  return file;
}

function zip(name = 'game.zip', size = 10 * MB): File {
  return sizedFile(name, size);
}

/** Draws the widget; `limitsSettingsHref` is given to an admin who may change the upload limits. */
function renderWidget(
  limitsSettingsHref: string | null = SETTINGS_HREF,
): ReturnType<typeof userEvent.setup> {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  render(
    <QueryClientProvider client={client}>
      <GameBuildUpload
        gameId={GAME_ID}
        onUploaded={uploaded}
        limitsSettingsHref={limitsSettingsHref}
      />
    </QueryClientProvider>,
  );
  return userEvent.setup({ applyAccept: false });
}

function limitsLink(): HTMLElement | null {
  return screen.queryByRole('link', { name: LIMITS_LINK });
}

function inputOf(testId: string): HTMLInputElement {
  const input = screen.getByTestId(testId);
  if (!(input instanceof HTMLInputElement)) {
    throw new Error(`${testId} is not an input`);
  }
  return input;
}

/** A send (or resume) that waits for the test, and rejects as the real client does when aborted. */
type Pending<Options> = {
  options: () => Options;
  progress: (sentBytes: number, totalBytes: number) => void;
  finish: (completed?: CompletedUpload) => void;
  fail: (error: unknown) => void;
};

type Settle = { resolve: (value: CompletedUpload) => void; reject: (error: unknown) => void };

/** The promise a pending send answers: settled by the test, rejected when the widget aborts. */
function heldPromise(
  signal: AbortSignal,
  keep: (settle: Settle) => void,
): Promise<CompletedUpload> {
  return new Promise((resolve, reject) => {
    keep({ resolve, reject });
    signal.addEventListener('abort', () => {
      reject(new DOMException('Stopped', 'AbortError'));
    });
  });
}

function controls<Options extends { onProgress: (progress: UploadProgress) => void }>(
  given: () => Options | undefined,
  settled: () => Settle | undefined,
): Pending<Options> {
  const options = (): Options => {
    const value = given();
    if (value === undefined) {
      throw new Error('not called yet');
    }
    return value;
  };
  return {
    options,
    progress: (sentBytes, totalBytes) => {
      act(() => {
        options().onProgress({ sentBytes, totalBytes });
      });
    },
    finish: (completed = COMPLETED) => {
      settled()?.resolve(completed);
    },
    fail: (error) => {
      settled()?.reject(error);
    },
  };
}

function pendingSend({ opensSession = true } = {}): Pending<BuildSendOptions> {
  let given: BuildSendOptions | undefined;
  let settle: Settle | undefined;
  api.sendBuild.mockImplementationOnce((options) => {
    given = options;
    if (opensSession) {
      options.onSessionOpened(SESSION_ID);
    }
    return heldPromise(options.signal, (each) => {
      settle = each;
    });
  });
  return controls(
    () => given,
    () => settle,
  );
}

function pendingResume(): Pending<ResumeOptions> {
  let given: ResumeOptions | undefined;
  let settle: Settle | undefined;
  api.resumeBuild.mockImplementationOnce((options) => {
    given = options;
    return heldPromise(options.signal, (each) => {
      settle = each;
    });
  });
  return controls(
    () => given,
    () => settle,
  );
}

function chosenOf(call: { chosen: ChosenBuild }): ChosenBuild {
  return call.chosen;
}

async function startZip(user: ReturnType<typeof userEvent.setup>, file = zip()): Promise<void> {
  await screen.findByText(RULES);
  await user.upload(inputOf('build-zip-input'), file);
}

beforeEach(() => {
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  uploaded.mockReset();
  api.getUploadLimits.mockResolvedValue(LIMITS);
  api.deleteUploadSession.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('GameBuildUpload', () => {
  it('shows the limits before anything is chosen, and the choices only once they are known', async () => {
    let answer: (limits: UploadLimits) => void = () => undefined;
    api.getUploadLimits.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderWidget();
    expect(screen.getByRole('group', { name: 'Upload a build' })).toBeDefined();
    expect(screen.getByText('Loading the upload limits…')).toBeDefined();
    const zipButton = screen.getByRole('button', { name: 'Choose ZIP file' });
    expect(zipButton).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Choose folder' })).toHaveProperty('disabled', true);
    answer(LIMITS);
    const rules = await screen.findByText(
      "A .zip file up to 500 MB, or the game's folder: up to 5,000 files and 1 GB in all, each file at most 64 MB.",
    );
    expect(zipButton).toHaveProperty('disabled', false);
    expect(zipButton.getAttribute('aria-describedby')).toBe(rules.id);
  });

  it('says when the limits could not be loaded, and loads them again on Retry', async () => {
    api.getUploadLimits.mockRejectedValueOnce(new Error('down'));
    const user = renderWidget();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The upload limits could not be loaded.',
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(RULES)).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the choose buttons open the file pickers; the folder picker takes a whole folder', async () => {
    const user = renderWidget();
    await screen.findByText(RULES);
    const zipClick = vi.spyOn(inputOf('build-zip-input'), 'click');
    const folderClick = vi.spyOn(inputOf('build-folder-input'), 'click');
    await user.click(screen.getByRole('button', { name: 'Choose ZIP file' }));
    expect(zipClick).toHaveBeenCalledTimes(1);
    expect(folderClick).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Choose folder' }));
    expect(folderClick).toHaveBeenCalledTimes(1);
    expect(inputOf('build-folder-input').hasAttribute('webkitdirectory')).toBe(true);
    expect(inputOf('build-folder-input').multiple).toBe(true);
    expect(inputOf('build-zip-input').accept).toBe('.zip,application/zip');
  });

  it('says under 768 px that a desktop is recommended (P8-AD-13)', async () => {
    renderWidget();
    const note = await screen.findByRole('note');
    expect(note.textContent).toBe('A desktop is recommended for this.');
    // Hidden from the `md` width (768 px) up by CSS alone.
    expect(note.classList.contains('md:hidden')).toBe(true);
  });

  it('refuses a file that is not a ZIP before sending anything, with no settings link', async () => {
    const user = renderWidget();
    await startZip(user, sizedFile('game.rar', 10));
    expect((await screen.findByRole('alert')).textContent).toBe(
      "“game.rar” is not a ZIP file. Choose a .zip file, or choose the game's folder.",
    );
    expect(limitsLink()).toBeNull();
    expect(api.sendBuild).not.toHaveBeenCalled();
  });

  it('refuses a ZIP over the limit before sending anything, linking to the upload settings', async () => {
    const user = renderWidget();
    await startZip(user, zip('big.zip', 600 * MB));
    expect((await screen.findByRole('alert')).textContent).toBe(
      '“big.zip” is 600 MB. The largest ZIP file allowed is 500 MB.',
    );
    expect(limitsLink()?.getAttribute('href')).toBe(SETTINGS_HREF);
    expect(api.sendBuild).not.toHaveBeenCalled();
  });

  it('gives no settings link to an admin who may not change the limits', async () => {
    const user = renderWidget(null);
    await startZip(user, zip('big.zip', 600 * MB));
    expect((await screen.findByRole('alert')).textContent).toMatch(/largest ZIP file allowed/);
    expect(limitsLink()).toBeNull();
  });

  it('links a folder over a limit to the upload settings', async () => {
    api.getUploadLimits.mockResolvedValue({ ...LIMITS, maxFileCount: 1 });
    const user = renderWidget();
    await screen.findByText(/A \.zip file up to 500 MB/);
    await user.upload(inputOf('build-folder-input'), [
      sizedFile('index.html', 10, 'my-game/index.html'),
      sizedFile('game.js', 10, 'my-game/game.js'),
    ]);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The folder has 2 files. The most allowed is 1.',
    );
    expect(limitsLink()?.getAttribute('href')).toBe(SETTINGS_HREF);
  });

  it('links an upload the API refused as too large to the upload settings', async () => {
    api.sendBuild.mockRejectedValueOnce(
      new ApiError({
        status: 413,
        code: 'UPLOAD_TOO_LARGE',
        message: 'The game holds 2 GB. The most a game can hold is 1 GB.',
        requestId: 'req-2',
      }),
    );
    const user = renderWidget();
    await startZip(user);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The game holds 2 GB. The most a game can hold is 1 GB.',
    );
    expect(limitsLink()?.getAttribute('href')).toBe(SETTINGS_HREF);
  });

  it('refuses two files dropped at once', async () => {
    renderWidget();
    await screen.findByText(RULES);
    fireEvent.drop(screen.getByTestId('build-drop-area'), {
      dataTransfer: { files: [zip('a.zip'), zip('b.zip')] },
    });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Choose one ZIP file, or the game’s folder.',
    );
    expect(api.sendBuild).not.toHaveBeenCalled();
  });

  it('sends a dropped ZIP, marking the area while a file is over it', async () => {
    pendingSend();
    renderWidget();
    await screen.findByText(RULES);
    const area = screen.getByTestId('build-drop-area');
    fireEvent.dragOver(area);
    expect(area.className).toContain('border-acc');
    fireEvent.dragLeave(area);
    expect(area.className).not.toContain('border-acc');
    fireEvent.dragOver(area);
    fireEvent.drop(area, { dataTransfer: { files: [zip()] } });
    expect(await screen.findByRole('progressbar', { name: 'Uploading game.zip' })).toBeDefined();
    expect(api.sendBuild).toHaveBeenCalledTimes(1);
  });

  it('uploads a ZIP with its progress, speed and time left, then says the build is being checked', async () => {
    const send = pendingSend();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const user = renderWidget();
    const file = zip('game.zip', 10 * MB);
    await startZip(user, file);
    const options = send.options();
    expect(options.gameId).toBe(GAME_ID);
    expect(chosenOf(options)).toEqual({ kind: 'ZIP', file });

    const bar = screen.getByRole('progressbar', { name: 'Uploading game.zip' });
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(screen.getByText('0% · 0 bytes of 10 MB')).toBeDefined();
    expect(screen.queryByTestId('build-drop-area')).toBeNull();

    send.progress(1 * MB, 10 * MB);
    expect(screen.getByText('10% · 1 MB of 10 MB')).toBeDefined();
    // Rounded down: 100% only once everything is sent.
    send.progress(Math.ceil(1.999 * MB), 10 * MB);
    expect(bar.getAttribute('aria-valuenow')).toBe('19');
    now = 2_000;
    send.progress(5 * MB, 10 * MB);
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByText('50% · 5 MB of 10 MB · 2 MB/s · about 3 seconds left')).toBeDefined();

    send.finish();
    expect((await screen.findByRole('status')).textContent).toBe(
      '“game.zip” is uploaded. The new build is being checked now.',
    );
    expect(uploaded).toHaveBeenCalledWith(BUILD_ID);
    // Another build can follow straight away.
    expect(screen.getByRole('button', { name: 'Choose ZIP file' })).toBeDefined();
  });

  it('sends a folder without the operating system’s leftovers', async () => {
    pendingSend();
    const user = renderWidget();
    await screen.findByText(RULES);
    const index = sizedFile('index.html', 10, 'my-game/index.html');
    const script = sizedFile('game.js', 20, 'my-game/js/game.js');
    await user.upload(inputOf('build-folder-input'), [
      sizedFile('.DS_Store', 5, 'my-game/.DS_Store'),
      index,
      script,
    ]);
    const options = api.sendBuild.mock.lastCall?.[0];
    expect(options === undefined ? undefined : chosenOf(options)).toEqual({
      kind: 'FOLDER',
      folderName: 'my-game',
      files: [
        { relativePath: 'my-game/index.html', file: index },
        { relativePath: 'my-game/js/game.js', file: script },
      ],
    });
    expect(screen.getByRole('progressbar', { name: 'Uploading my-game' })).toBeDefined();
    expect(screen.getByText('0% · 0 bytes of 30 bytes')).toBeDefined();
  });

  it('refuses a folder with a file too big for a folder upload, and suggests a ZIP', async () => {
    const user = renderWidget();
    await screen.findByText(RULES);
    await user.upload(inputOf('build-folder-input'), [
      sizedFile('index.html', 10, 'my-game/index.html'),
      sizedFile('intro.mp4', 65 * MB, 'my-game/intro.mp4'),
    ]);
    expect((await screen.findByRole('alert')).textContent).toBe(
      '“my-game/intro.mp4” is 65 MB. One file of a folder can be at most 64 MB: upload the game as a ZIP file instead.',
    );
    // 64 MB is not a setting, so there is nothing to change there.
    expect(limitsLink()).toBeNull();
    expect(api.sendBuild).not.toHaveBeenCalled();
  });

  it('pauses, keeping the session, and resumes from it', async () => {
    const send = pendingSend();
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const user = renderWidget();
    const file = zip();
    await startZip(user, file);
    send.progress(2 * MB, 10 * MB);
    now = 2_000;
    send.progress(4 * MB, 10 * MB);
    expect(screen.getByText('40% · 4 MB of 10 MB · 1 MB/s · about 6 seconds left')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(send.options().signal.reason).toBeInstanceOf(UploadPausedError);
    expect(await screen.findByText('Paused. What has arrived is kept.')).toBeDefined();
    expect(screen.getByText('40% · 4 MB of 10 MB')).toBeDefined();
    expect(api.deleteUploadSession).not.toHaveBeenCalled();

    const resume = pendingResume();
    await user.click(screen.getByRole('button', { name: 'Resume' }));
    expect(resume.options().uploadSessionId).toBe(SESSION_ID);
    expect(chosenOf(resume.options())).toEqual({ kind: 'ZIP', file });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDefined();
    resume.progress(10 * MB, 10 * MB);
    resume.finish();
    expect((await screen.findByRole('status')).textContent).toMatch(/is uploaded/);
    expect(uploaded).toHaveBeenCalledWith(BUILD_ID);
  });

  it('cancels a running upload: the client deletes its session', async () => {
    const send = pendingSend();
    const user = renderWidget();
    await startZip(user);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(send.options().signal.aborted).toBe(true);
    expect(send.options().signal.reason).not.toBeInstanceOf(UploadPausedError);
    expect((await screen.findByRole('status')).textContent).toBe('Upload cancelled.');
    expect(api.deleteUploadSession).not.toHaveBeenCalled();
    expect(screen.getByTestId('build-drop-area')).toBeDefined();
  });

  it('cancels a paused upload by deleting its session', async () => {
    pendingSend();
    const user = renderWidget();
    await startZip(user);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await screen.findByText('Paused. What has arrived is kept.');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.deleteUploadSession).toHaveBeenCalledWith(SESSION_ID);
    expect((await screen.findByRole('status')).textContent).toBe('Upload cancelled.');
  });

  it('carries on by itself once the connection is back', async () => {
    const listen = vi.spyOn(window, 'addEventListener');
    const send = pendingSend();
    const user = renderWidget();
    const file = zip();
    await startZip(user, file);
    send.progress(3 * MB, 10 * MB);
    send.fail(new ConnectionLostError(SESSION_ID));
    expect(
      await screen.findByText(
        'The connection dropped. The upload carries on by itself when it is back.',
      ),
    ).toBeDefined();
    expect(screen.getByText('30% · 3 MB of 10 MB')).toBeDefined();
    expect(api.resumeBuild).not.toHaveBeenCalled();
    // Waiting for the connection is still an upload in progress.
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    // The listener is added in an effect, a moment after the screen shows the message: wait for it.
    await waitFor(() => {
      expect(listen).toHaveBeenCalledWith('online', expect.any(Function));
    });
    const resume = pendingResume();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(resume.options().uploadSessionId).toBe(SESSION_ID);
    expect(chosenOf(resume.options())).toEqual({ kind: 'ZIP', file });
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeDefined();
    // Once running again, another `online` does not start a second resume.
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(api.resumeBuild).toHaveBeenCalledTimes(1);
  });

  it('starts one resume when the browser says it is online twice at once', async () => {
    const listen = vi.spyOn(window, 'addEventListener');
    const send = pendingSend();
    const user = renderWidget();
    await startZip(user);
    send.fail(new ConnectionLostError(SESSION_ID));
    await screen.findByText(/The connection dropped/);
    // The listener is added in an effect, a moment after the screen shows the message: wait for it.
    await waitFor(() => {
      expect(listen).toHaveBeenCalledWith('online', expect.any(Function));
    });
    pendingResume();
    act(() => {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
    });
    expect(api.resumeBuild).toHaveBeenCalledTimes(1);
  });

  it('tries again now and then while the browser says it is online, and on Resume', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const every = vi.spyOn(window, 'setInterval');
    const send = pendingSend();
    const user = userEventWithTimers();
    await startZip(user);
    send.fail(new ConnectionLostError(SESSION_ID));
    await screen.findByText(/The connection dropped/);
    // The retry timer starts in an effect, a moment after the screen shows the message: wait for it.
    await waitFor(() => {
      expect(every).toHaveBeenCalledWith(expect.any(Function), RECONNECT_EVERY_MS);
    });
    expect(RECONNECT_EVERY_MS).toBe(10_000);

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      vi.advanceTimersByTime(RECONNECT_EVERY_MS);
    });
    expect(api.resumeBuild).not.toHaveBeenCalled();

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const again = pendingResume();
    act(() => {
      vi.advanceTimersByTime(RECONNECT_EVERY_MS);
    });
    expect(api.resumeBuild).toHaveBeenCalledTimes(1);

    // Still down: wait again, and the admin can also press Resume.
    again.fail(new ConnectionLostError(SESSION_ID));
    await screen.findByText(/The connection dropped/);
    pendingResume();
    await user.click(screen.getByRole('button', { name: 'Resume' }));
    expect(api.resumeBuild).toHaveBeenCalledTimes(2);
  });

  it('says why an upload failed, and offers to try again or choose another build', async () => {
    const send = pendingSend();
    const user = renderWidget();
    const file = zip();
    await startZip(user, file);
    send.fail(
      new UploadFailedError('The file could not be sent. Check your connection and try again.'),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The file could not be sent. Check your connection and try again.',
    );
    expect(uploaded).not.toHaveBeenCalled();

    pendingSend();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(api.sendBuild).toHaveBeenCalledTimes(2);
    expect(chosenOf(api.sendBuild.mock.calls[1]?.[0] ?? send.options())).toEqual({
      kind: 'ZIP',
      file,
    });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByText('Upload cancelled.');

    const third = pendingSend();
    await startZip(user);
    third.fail(new Error('boom'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The build could not be uploaded. Please try again.',
    );
    await user.click(screen.getByRole('button', { name: 'Choose another build' }));
    expect(screen.getByTestId('build-drop-area')).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it("shows the API's own message when it refuses the upload", async () => {
    api.sendBuild.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'The path "a\\b.js" is not allowed.',
        requestId: 'req-1',
      }),
    );
    const user = renderWidget();
    await startZip(user);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The path "a\\b.js" is not allowed.',
    );
    expect(limitsLink()).toBeNull();
  });

  it('asks before the tab closes while an upload runs or waits, and not otherwise', async () => {
    const GUARD_WAIT = { timeout: 5000 };
    const leave = (): boolean => {
      const leaving = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(leaving);
      return leaving.defaultPrevented;
    };
    pendingSend();
    const user = renderWidget();
    await screen.findByText(RULES);
    expect(leave()).toBe(false);
    // The guard follows the upload's state in an effect, a moment after the screen shows it: wait for it,
    // longer than the default second, as a busy CI machine once took more (run 49776087281).
    await startZip(user);
    await waitFor(() => {
      expect(leave()).toBe(true);
    }, GUARD_WAIT);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await screen.findByText(/Paused/);
    await waitFor(() => {
      expect(leave()).toBe(true);
    }, GUARD_WAIT);
    const resume = pendingResume();
    await user.click(screen.getByRole('button', { name: 'Resume' }));
    expect(leave()).toBe(true);
    resume.finish();
    await screen.findByText(/is uploaded/);
    await waitFor(() => {
      expect(leave()).toBe(false);
    }, GUARD_WAIT);
  });

  it('stops a running upload when the screen goes away', async () => {
    const send = pendingSend();
    const user = renderWidget();
    await startZip(user);
    cleanup();
    expect(send.options().signal.aborted).toBe(true);
    expect(api.deleteUploadSession).not.toHaveBeenCalled();
  });

  it('deletes a paused upload’s session when the screen goes away', async () => {
    pendingSend();
    const user = renderWidget();
    await startZip(user);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await screen.findByText(/Paused/);
    cleanup();
    await waitFor(() => {
      expect(api.deleteUploadSession).toHaveBeenCalledWith(SESSION_ID);
    });
  });

  it('leaves nothing to delete when the screen goes away before a session opened', async () => {
    pendingSend({ opensSession: false });
    const user = renderWidget();
    await startZip(user);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await screen.findByText(/Paused/);
    cleanup();
    expect(api.deleteUploadSession).not.toHaveBeenCalled();
  });
});

/** `userEvent` that moves the fake clock along with its own waits. */
function userEventWithTimers(): ReturnType<typeof userEvent.setup> {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  render(
    <QueryClientProvider client={client}>
      <GameBuildUpload gameId={GAME_ID} onUploaded={uploaded} limitsSettingsHref={null} />
    </QueryClientProvider>,
  );
  return userEvent.setup({ applyAccept: false, advanceTimers: vi.advanceTimersByTime });
}
