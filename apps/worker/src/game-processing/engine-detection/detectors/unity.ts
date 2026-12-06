/**
 * Unity WebGL builds (kyp/backend/game-pipeline.md section 8). Current exports have a `Build/` folder with
 * `<name>.loader.js`, `.framework.js`, `.wasm` and `.data` (each perhaps `.br`, `.gz` or `.unityweb`), and
 * an entry page calling `createUnityInstance`. Older ones (2019 and before) use `UnityLoader.js` with a
 * `.json` config.
 */
import { matchOf, findFile, signalFrom, type EngineDetector } from '../types.js';

/** A `Build/` file of the given kind, perhaps pre-compressed. */
function buildFile(kind: string): RegExp {
  return new RegExp(`^[^/]+\\.${kind}(?:\\.(?:br|gz|unityweb))?$`, 'iu');
}

function inBuildFolder(paths: readonly string[]): string[] {
  return paths.filter((path) => /(?:^|\/)Build\/[^/]+$/iu.test(path));
}

export const unityDetector: EngineDetector = {
  gameType: 'UNITY_WEBGL',
  detect: (build) => {
    const buildFiles = inBuildFolder(build.paths);
    const loaderCall = /\bcreateUnityInstance\s*\(|\bUnityLoader\.instantiate\s*\(/u;
    return matchOf('UNITY_WEBGL', [
      signalFrom(
        true,
        findFile(buildFiles, /\.loader\.js$/iu),
        (path) => `${path} is a Unity loader.`,
      ),
      signalFrom(
        true,
        findFile(build.paths, /^UnityLoader\.js$/iu),
        (path) => `${path} is the older Unity loader.`,
      ),
      signalFrom(
        true,
        build.entryHtml !== null && loaderCall.test(build.entryHtml) ? 'entry' : undefined,
        () => 'The entry page starts a Unity instance.',
      ),
      signalFrom(
        false,
        findFile(buildFiles, buildFile('framework\\.js')),
        (path) => `${path} is a Unity framework file.`,
      ),
      signalFrom(
        false,
        findFile(buildFiles, buildFile('wasm')),
        (path) => `${path} is WebAssembly in a Build folder.`,
      ),
      signalFrom(
        false,
        findFile(buildFiles, buildFile('data')),
        (path) => `${path} is a data file in a Build folder.`,
      ),
      signalFrom(
        false,
        build.paths.find((path) => /(?:^|\/)TemplateData\//iu.test(path)),
        (path) =>
          `${path.slice(0, path.search(/TemplateData\//iu) + 'TemplateData'.length)}/ is Unity's page template folder.`,
      ),
    ]);
  },
};
