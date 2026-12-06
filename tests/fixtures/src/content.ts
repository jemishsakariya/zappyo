/**
 * The small pieces of content the fixtures are made of: a tiny game, a valid PNG, a harmless file that
 * looks like a Windows program, and the EICAR antivirus test string.
 */
import { crc32, deflateSync } from 'node:zlib';

/** A plain HTML5 Canvas game in three files, used by the good builds. */
export function minimalGameFiles(): { path: string; data: Buffer | string }[] {
  return [
    {
      path: 'index.html',
      data: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Fixture game</title>
    <style>html, body { margin: 0; height: 100%; background: #111; } canvas { display: block; }</style>
  </head>
  <body>
    <canvas id="game" width="320" height="240"></canvas>
    <script src="js/game.js"></script>
  </body>
</html>
`,
    },
    {
      path: 'js/game.js',
      data: `// Fixture game: a square bounces inside the canvas, with the logo drawn in the corner.
const canvas = document.getElementById('game');
const context = canvas.getContext('2d');
const logo = new Image();
logo.src = 'img/logo.png';
let x = 20;
let speed = 2;
function frame() {
  x += speed;
  if (x < 0 || x > canvas.width - 20) speed = -speed;
  context.fillStyle = '#111';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ffcc00';
  context.fillRect(x, 110, 20, 20);
  if (logo.complete) context.drawImage(logo, 4, 4);
  requestAnimationFrame(frame);
}
document.title = 'Fixture game: running';
requestAnimationFrame(frame);
`,
    },
    { path: 'img/logo.png', data: solidColourPng(16, 16, [255, 204, 0, 255]) },
  ];
}

/** A valid PNG of one colour (RGBA, 8 bits per channel). */
export function solidColourPng(
  width: number,
  height: number,
  [red, green, blue, alpha]: [number, number, number, number],
): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(6, 9); // colour type: RGBA
  // Compression, filter and interlace methods are all 0.

  const row = Buffer.alloc(1 + width * 4); // each row starts with filter type 0 (none)
  for (let column = 0; column < width; column += 1) {
    row.set([red, green, blue, alpha], 1 + column * 4);
  }
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, checksum]);
}

/**
 * The start of a Windows program (PE) file: the `MZ` header, the pointer at 0x3C, and the `PE\0\0`
 * signature with an x86-64 machine type. It has no code, so nothing can run it, but a magic-bytes check
 * must still recognise it as an executable.
 */
export function fakeWindowsExecutable(): Buffer {
  const file = Buffer.alloc(256);
  file.write('MZ', 0, 'ascii');
  file.writeUInt32LE(0x80, 0x3c); // where the PE header starts
  file.write('PE\0\0', 0x80, 'ascii');
  file.writeUInt16LE(0x8664, 0x84); // machine: x86-64
  return file;
}

/**
 * The EICAR antivirus test file: 68 harmless bytes that every virus scanner reports as infected
 * (https://www.eicar.org). It is joined from parts so this source file itself never matches, and written
 * only into the git-ignored `generated/` folder at test time, never committed (kyp/testing.md section 5).
 */
export function eicarTestFile(): Buffer {
  return Buffer.from(
    ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-', 'ANTIVIRUS-TEST-FILE!$H+H*'].join(''),
    'ascii',
  );
}

/** The SHA-256 of the EICAR test file, so a test can prove the string above was not mistyped. */
export const EICAR_SHA256 = '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f';
