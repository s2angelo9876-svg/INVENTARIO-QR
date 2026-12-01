import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_FIXTURES_DIR = path.join(__dirname, 'generated');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

/**
 * Generates a valid uncompressed-filter RGBA/RGB PNG buffer with a subtle
 * diagonal stripe so each fixture has distinct pixel data.
 */
export function createSolidPng(
  width: number,
  height: number,
  rgb: readonly [number, number, number],
): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      const accent = (x + y) % 8 === 0 ? 30 : 0;
      raw[px] = Math.min(255, rgb[0] + accent);
      raw[px + 1] = Math.min(255, rgb[1] + accent);
      raw[px + 2] = Math.min(255, rgb[2] + accent);
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const FIXTURE_COLORS: ReadonlyArray<readonly [number, number, number]> = [
  [30, 64, 175],   // azul institucional
  [185, 28, 28],   // rojo institucional
  [21, 128, 61],   // verde
  [180, 83, 9],    // ámbar
  [71, 85, 105],   // pizarra
];

/**
 * Ensures 5 valid small PNG fixture files exist in `targetDir` and returns their paths.
 */
export function ensureFixtureImages(targetDir: string = DEFAULT_FIXTURES_DIR): string[] {
  fs.mkdirSync(targetDir, { recursive: true });
  return FIXTURE_COLORS.map((color, index) => {
    const filePath = path.join(targetDir, `foto-${index + 1}.png`);
    const png = createSolidPng(32, 32, color);
    fs.writeFileSync(filePath, png);
    return filePath;
  });
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const files = ensureFixtureImages();
  console.log(`Generadas ${files.length} imágenes PNG en ${DEFAULT_FIXTURES_DIR}`);
}
