/**
 * `docker build` of one release image from the repository root, shared by `pnpm docker:smoke`,
 * `pnpm prod:check` and `pnpm backup:check` (which also builds the backup image). Behind a network that
 * re-signs TLS, `extraCaFile` is handed to the build as the `extra_ca` secret: used for downloads only,
 * never stored in the image.
 */
import { spawnSync } from 'node:child_process';

export type ReleaseImage = 'api' | 'worker' | 'web' | 'admin' | 'migrate' | 'backup';

export function buildImage(options: {
  root: string;
  image: ReleaseImage;
  tag: string;
  extraCaFile: string | null;
}): void {
  const secret =
    options.extraCaFile === null ? [] : ['--secret', `id=extra_ca,src=${options.extraCaFile}`];
  const result = spawnSync(
    'docker',
    [
      'build',
      '-q',
      ...secret,
      '-f',
      `infrastructure/docker/${options.image}.Dockerfile`,
      '-t',
      options.tag,
      '.',
    ],
    { cwd: options.root, stdio: 'inherit' },
  );
  if (result.status !== 0) {
    throw new Error(`The ${options.image} image did not build.`);
  }
}
