import { screen, within } from '@testing-library/react';
import type { AdminBuild } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderInPanel } from '@/test/admin-users-samples';
import { BUILD_GAME_ID, sampleAdminBuild } from '@/test/build-samples';
import { attributeOf, textOf } from '@/test/dom-text';

import { BuildDetail } from './build-detail';

const api = vi.hoisted(() => ({
  getBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  listBuilds: vi.fn(),
  updateBuild: vi.fn(),
  retryBuild: vi.fn<(gameId: string, buildId: string) => Promise<AdminBuild>>(),
  cancelBuild: vi.fn(),
}));
vi.mock('../api/builds.api', () => api);

const BUILD_ID = sampleAdminBuild().id;

function renderDetail(build: AdminBuild, canChange = true): ReturnType<typeof renderInPanel> {
  api.getBuild.mockResolvedValue(build);
  return renderInPanel(
    <BuildDetail
      gameId={BUILD_GAME_ID}
      buildId={BUILD_ID}
      canChange={canChange}
      canPreview={false}
    />,
  );
}

/** A section's facts as "label: value" lines. */
function facts(section: string): string[] {
  const region = screen.getByRole('region', { name: section });
  return within(region)
    .getAllByRole('term')
    .map((term) => `${textOf(term)}: ${textOf(term.nextElementSibling)}`);
}

beforeEach(() => {
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
});

describe('the build detail', () => {
  it('shows the status panel without a link to itself, and a way back to the builds', async () => {
    renderDetail(sampleAdminBuild());
    const panel = await screen.findByRole('region', { name: 'Version 1' });
    expect(within(panel).getByRole('heading', { level: 2, name: 'Version 1' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'View the build’s details' })).toBeNull();
    expect(attributeOf(screen.getByRole('link', { name: 'All builds' }), 'href')).toBe(
      `/games/${BUILD_GAME_ID}/builds`,
    );
  });

  it('says what the build is and who uploaded it', async () => {
    renderDetail(sampleAdminBuild({ versionNote: 'Fixes the jump.' }));
    await screen.findByRole('region', { name: 'About this build' });
    expect(facts('About this build')).toEqual([
      'Uploaded by: Asha Admin',
      'Uploaded: 10 Dec 2026, 10:00',
      'Processed: 10 Dec 2026, 10:05',
      'Files: 12',
      'Size: 2.5 MB',
      'Start file: index.html',
      'Note: Fixes the jump.',
    ]);
  });

  it('shows what is not known yet, an unknown uploader and deleted files', async () => {
    renderDetail(
      sampleAdminBuild({
        status: 'PROCESSING',
        processingStage: 'EXTRACT',
        uploadedBy: null,
        processedAt: null,
        fileCount: null,
        totalSizeBytes: null,
        entryPoint: null,
        filesDeletedAt: '2026-12-11T09:00:00.000Z',
        detectionDetails: null,
        detectedGameType: null,
        scanResult: null,
        processingLog: [],
      }),
    );
    await screen.findByRole('region', { name: 'About this build' });
    expect(facts('About this build')).toEqual([
      'Uploaded by: Unknown',
      'Uploaded: 10 Dec 2026, 10:00',
      'Processed: —',
      'Files: —',
      'Size: —',
      'Start file: None',
      'Files deleted: 11 Dec 2026, 09:00',
    ]);
    expect(facts('Detection')).toEqual([
      'Detected engine: Unknown — treated as HTML5',
      'Engine chosen by hand: None',
      'What was seen: Nothing yet',
    ]);
    expect(screen.getByText('The safety checks have not finished yet.')).toBeTruthy();
    expect(screen.getByText('Nothing has been logged yet.')).toBeTruthy();
  });

  it('shows what detection found, as advice', async () => {
    renderDetail(
      sampleAdminBuild({
        gameTypeOverride: 'HTML5',
        detectionDetails: {
          gameType: 'PHASER',
          confidence: 0.874,
          evidence: ['phaser.min.js found', 'Phaser.Game call'],
          entryPointCandidates: ['index.html', 'menu.html'],
        },
      }),
    );
    await screen.findByRole('region', { name: 'Detection' });
    expect(facts('Detection')).toEqual([
      'Detected engine: Phaser (87% sure)',
      'Engine chosen by hand: HTML5',
      'What was seen: phaser.min.js foundPhaser.Game call',
      'HTML files found: index.htmlmenu.html',
    ]);
    expect(screen.getByText(/Advice, not a verdict/)).toBeTruthy();
  });

  it('lists no HTML files when detection found none to choose from', async () => {
    renderDetail(
      sampleAdminBuild({
        detectionDetails: {
          gameType: 'HTML5',
          confidence: 1,
          evidence: ['index.html at the root'],
          entryPointCandidates: [],
        },
      }),
    );
    await screen.findByRole('region', { name: 'Detection' });
    expect(facts('Detection')).toEqual([
      'Detected engine: Phaser (100% sure)',
      'Engine chosen by hand: None',
      'What was seen: index.html at the root',
    ]);
  });

  it('shows a clean scan', async () => {
    renderDetail(sampleAdminBuild());
    await screen.findByRole('region', { name: 'Safety checks' });
    expect(facts('Safety checks')).toEqual([
      'Malware scan: Clean',
      'Refused files: None',
      'Findings: None',
      'Unknown file types: None',
      'Left out (system files): None',
    ]);
  });

  it('shows everything the safety checks found', async () => {
    renderDetail(
      sampleAdminBuild({
        status: 'REJECTED',
        errorCode: 'MALWARE_DETECTED',
        errorMessage: 'Flagged.',
        scanResult: {
          malware: { status: 'INFECTED', signature: 'Eicar-Signature', path: 'game/eicar.com' },
          forbiddenFiles: ['tools/run.exe'],
          unknownFileTypes: ['data/level.xyz'],
          findings: [
            { rule: 'eval', severity: 'ADVISORY', path: 'game.js', message: 'Uses eval.' },
            { rule: 'miner', severity: 'BLOCK', path: 'miner.js', message: 'Mines coins.' },
          ],
          skippedFiles: ['__MACOSX/a', '.DS_Store'],
        },
      }),
    );
    await screen.findByRole('region', { name: 'Safety checks' });
    expect(facts('Safety checks')).toEqual([
      'Malware scan: Flagged: Eicar-Signature in game/eicar.com',
      'Refused files: tools/run.exe',
      'Findings: Advice · game.js: Uses eval.Blocks the build · miner.js: Mines coins.',
      'Unknown file types: data/level.xyz',
      'Left out (system files): __MACOSX/a.DS_Store',
    ]);
  });

  it('names an infected file without a known signature or path', async () => {
    renderDetail(
      sampleAdminBuild({
        scanResult: {
          malware: { status: 'INFECTED', signature: null, path: null },
          forbiddenFiles: [],
          unknownFileTypes: [],
          findings: [],
          skippedFiles: [],
        },
      }),
    );
    await screen.findByRole('region', { name: 'Safety checks' });
    expect(facts('Safety checks')[0]).toBe('Malware scan: Flagged: unknown signature');
  });

  it('shows the whole log under its own anchor', async () => {
    renderDetail(sampleAdminBuild());
    const log = await screen.findByRole('region', { name: 'Log' });
    expect(log.id).toBe('build-log');
    expect(within(log).getAllByRole('listitem')).toHaveLength(2);
  });

  it('passes on whether the admin may change the build', async () => {
    renderDetail(
      sampleAdminBuild({ status: 'FAILED', errorCode: 'PROCESSING_ERROR', errorMessage: 'Oops.' }),
      false,
    );
    await screen.findByText('This build could not be processed.');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('says when the build cannot be loaded, with the way back', async () => {
    api.getBuild.mockRejectedValue(new Error('offline'));
    renderInPanel(
      <BuildDetail gameId={BUILD_GAME_ID} buildId={BUILD_ID} canChange canPreview={false} />,
    );
    expect(await screen.findByText('We could not load this build')).toBeTruthy();
    expect(screen.getAllByText('We could not load this build')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'All builds' })).toBeTruthy();
  });
});
