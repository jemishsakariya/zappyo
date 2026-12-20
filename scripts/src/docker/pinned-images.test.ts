import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  imagesInCompose,
  imagesInDockerfile,
  isPinned,
  pinnedImageOf,
  readOutsideImages,
} from './pinned-images.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const DIGEST = `sha256:${'a'.repeat(64)}`;

describe('imagesInDockerfile', () => {
  it('reads the image of each stage and leaves out the earlier stages', () => {
    const text = [
      `FROM node:24-alpine@${DIGEST} AS base`,
      'RUN true',
      'FROM base AS build',
      `FROM --platform=linux/amd64 postgres:18-alpine@${DIGEST} AS runtime`,
    ].join('\n');

    expect(imagesInDockerfile(text)).toEqual([
      `node:24-alpine@${DIGEST}`,
      `postgres:18-alpine@${DIGEST}`,
    ]);
  });
});

describe('imagesInCompose', () => {
  it('reads the outside images and leaves out our own release images', () => {
    const text = [
      'services:',
      '  proxy:',
      `    image: nginx:1.30-alpine@${DIGEST}`,
      '  web:',
      '    image: ${ZAPPYO_IMAGE_REPOSITORY:?}/web:${ZAPPYO_IMAGE_TAG:?}',
    ].join('\n');

    expect(imagesInCompose(text)).toEqual([`nginx:1.30-alpine@${DIGEST}`]);
  });
});

describe('the outside images of the release images and the production stack', () => {
  const images = readOutsideImages();

  it('are each named by tag and digest', () => {
    expect(images.length).toBeGreaterThan(10);
    expect(images.filter(({ reference }) => !isPinned(reference))).toEqual([]);
    expect(images.filter(({ reference }) => !/^[^@]+:[^@]+@/.test(reference))).toEqual([]);
  });

  it('are the list the CI pull steps read from pinned-images.sh', () => {
    const listed = execFileSync('sh', [path.join(ROOT, 'infrastructure/docker/pinned-images.sh')], {
      encoding: 'utf8',
    });

    expect(listed.split('\n').filter(Boolean)).toEqual(
      [...new Set(images.map(({ reference }) => reference))].sort(),
    );
  });

  it('finds the pinned Garage image that the backup check uses as its stand-in store', () => {
    expect(pinnedImageOf('dxflrs/garage')).toMatch(/^dxflrs\/garage:v[\d.]+@sha256:[0-9a-f]{64}$/);
    expect(() => pinnedImageOf('nothing/here')).toThrow('No outside image named nothing/here');
  });
});

describe('the runtime stage of each release image', () => {
  const dockerfiles = readdirSync(path.join(ROOT, 'infrastructure/docker')).filter((name) =>
    name.endsWith('.Dockerfile'),
  );

  it('upgrades its Alpine packages, so a fixed package does not wait for a new base image', () => {
    const missing = dockerfiles.filter((name) => {
      const text = readFileSync(path.join(ROOT, 'infrastructure/docker', name), 'utf8');
      const runtime = text.slice(text.indexOf(' AS runtime'));
      return !/\nRUN apk upgrade --no-cache\b/.test(runtime);
    });

    expect(dockerfiles).toHaveLength(6);
    expect(missing).toEqual([]);
  });
});
