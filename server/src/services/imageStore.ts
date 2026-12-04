import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export const MAX_IMAGES_PER_ITEM = 4;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

export class InvalidImageFormatError extends Error {
  constructor(message = 'Formato de imagen inválido. Solo se permiten JPEG, PNG o WebP') {
    super(message);
    this.name = 'InvalidImageFormatError';
  }
}

export interface ProcessedImage {
  id: string;
  full: Buffer;
  thumb: Buffer;
}

export interface ImageStorage {
  readonly mode: 'local' | 'r2';
  writeBatch(itemId: string, images: ProcessedImage[]): Promise<void>;
  readImage(itemId: string, imageId: string, size: 'full' | 'thumb'): Promise<Buffer | null>;
  deleteImage(itemId: string, imageId: string): Promise<void>;
}

export function assertSafePathSegment(segment: string): void {
  if (!SAFE_ID_REGEX.test(segment)) {
    throw new Error('Identificador de ruta inválido');
  }
}

export function getImagesRoot(storageDir: string): string {
  return path.resolve(storageDir, 'images');
}

export function resolveSafeItemImagePath(
  storageDir: string,
  itemId: string,
  imageId: string,
  size: 'full' | 'thumb'
): string {
  assertSafePathSegment(itemId);
  assertSafePathSegment(imageId);

  const root = getImagesRoot(storageDir);
  const filename = size === 'thumb' ? `${imageId}_thumb.webp` : `${imageId}.webp`;
  const target = path.resolve(root, itemId, filename);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Ruta fuera del directorio de imágenes');
  }
  return target;
}

export async function processImageBatch(
  files: Array<{ buffer: Buffer }>
): Promise<ProcessedImage[]> {
  const results: ProcessedImage[] = [];

  for (const file of files) {
    let meta: sharp.Metadata;
    try {
      meta = await sharp(file.buffer, { failOn: 'error' }).metadata();
    } catch {
      throw new InvalidImageFormatError();
    }

    if (
      !meta.format ||
      !ALLOWED_FORMATS.has(meta.format) ||
      !meta.width ||
      !meta.height ||
      meta.width <= 0 ||
      meta.height <= 0
    ) {
      throw new InvalidImageFormatError();
    }

    try {
      const [full, thumb] = await Promise.all([
        sharp(file.buffer, { failOn: 'error' })
          .rotate()
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer(),
        sharp(file.buffer, { failOn: 'error' })
          .rotate()
          .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer(),
      ]);

      results.push({
        id: crypto.randomUUID(),
        full,
        thumb,
      });
    } catch {
      throw new InvalidImageFormatError();
    }
  }

  return results;
}

export function writeProcessedImages(
  storageDir: string,
  itemId: string,
  images: ProcessedImage[]
): void {
  assertSafePathSegment(itemId);
  const itemDir = path.resolve(getImagesRoot(storageDir), itemId);
  const root = getImagesRoot(storageDir);
  if (!itemDir.startsWith(root + path.sep)) {
    throw new Error('Ruta fuera del directorio de imágenes');
  }
  fs.mkdirSync(itemDir, { recursive: true });

  const writtenPaths: string[] = [];
  try {
    for (const img of images) {
      const fullPath = resolveSafeItemImagePath(storageDir, itemId, img.id, 'full');
      const thumbPath = resolveSafeItemImagePath(storageDir, itemId, img.id, 'thumb');
      fs.writeFileSync(fullPath, img.full);
      writtenPaths.push(fullPath);
      fs.writeFileSync(thumbPath, img.thumb);
      writtenPaths.push(thumbPath);
    }
  } catch (err) {
    for (const p of writtenPaths) {
      fs.rmSync(p, { force: true });
    }
    throw err;
  }
}

export function deleteImageFiles(storageDir: string, itemId: string, imageId: string): void {
  const fullPath = resolveSafeItemImagePath(storageDir, itemId, imageId, 'full');
  const thumbPath = resolveSafeItemImagePath(storageDir, itemId, imageId, 'thumb');
  fs.rmSync(fullPath, { force: true });
  fs.rmSync(thumbPath, { force: true });
}

export class LocalImageStore implements ImageStorage {
  public readonly mode = 'local' as const;
  private readonly storageDir: string;

  constructor(storageDir: string) {
    this.storageDir = storageDir;
  }

  public async writeBatch(itemId: string, images: ProcessedImage[]): Promise<void> {
    writeProcessedImages(this.storageDir, itemId, images);
  }

  public async readImage(
    itemId: string,
    imageId: string,
    size: 'full' | 'thumb'
  ): Promise<Buffer | null> {
    const filePath = resolveSafeItemImagePath(this.storageDir, itemId, imageId, size);
    try {
      return await fsPromises.readFile(filePath);
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  public async deleteImage(itemId: string, imageId: string): Promise<void> {
    deleteImageFiles(this.storageDir, itemId, imageId);
  }
}
