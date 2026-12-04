import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  type ImageStorage,
  LocalImageStore,
  type ProcessedImage,
  assertSafePathSegment,
} from './imageStore.js';

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function resolveR2ConfigFromEnv(env: NodeJS.ProcessEnv = process.env): R2Config | null {
  const bucket = env.R2_BUCKET_NAME?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const explicitEndpoint = env.R2_ENDPOINT?.trim();

  if (!bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  const endpoint =
    explicitEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  if (!endpoint) {
    return null;
  }

  return { endpoint, bucket, accessKeyId, secretAccessKey };
}

export function buildR2ImageKey(
  itemId: string,
  imageId: string,
  size: 'full' | 'thumb'
): string {
  assertSafePathSegment(itemId);
  assertSafePathSegment(imageId);
  const filename = size === 'thumb' ? `${imageId}_thumb.webp` : `${imageId}.webp`;
  return `items/${itemId}/${filename}`;
}

export class R2ImageStore implements ImageStorage {
  public readonly mode = 'r2' as const;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: R2Config, customClient?: S3Client) {
    this.bucket = config.bucket;
    this.client =
      customClient ??
      new S3Client({
        region: 'auto',
        endpoint: config.endpoint,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  public async writeBatch(itemId: string, images: ProcessedImage[]): Promise<void> {
    assertSafePathSegment(itemId);
    const uploadedKeys: string[] = [];
    try {
      for (const img of images) {
        const fullKey = buildR2ImageKey(itemId, img.id, 'full');
        const thumbKey = buildR2ImageKey(itemId, img.id, 'thumb');

        const [fullRes, thumbRes] = await Promise.allSettled([
          this.client.send(
            new PutObjectCommand({
              Bucket: this.bucket,
              Key: fullKey,
              Body: img.full,
              ContentType: 'image/webp',
              CacheControl: 'private, max-age=31536000, immutable',
            })
          ),
          this.client.send(
            new PutObjectCommand({
              Bucket: this.bucket,
              Key: thumbKey,
              Body: img.thumb,
              ContentType: 'image/webp',
              CacheControl: 'private, max-age=31536000, immutable',
            })
          ),
        ]);

        if (fullRes.status === 'fulfilled') uploadedKeys.push(fullKey);
        if (thumbRes.status === 'fulfilled') uploadedKeys.push(thumbKey);

        if (fullRes.status === 'rejected') throw fullRes.reason;
        if (thumbRes.status === 'rejected') throw thumbRes.reason;
      }
    } catch (err) {
      await Promise.allSettled(
        uploadedKeys.map((key) =>
          this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
        )
      );
      throw err;
    }
  }

  public async readImage(
    itemId: string,
    imageId: string,
    size: 'full' | 'thumb'
  ): Promise<Buffer | null> {
    const key = buildR2ImageKey(itemId, imageId, size);
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
      if (!response.Body) return null;
      const bytes = await response.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (err: unknown) {
      const meta = err as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (meta?.name === 'NoSuchKey' || meta?.$metadata?.httpStatusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  public async deleteImage(itemId: string, imageId: string): Promise<void> {
    const fullKey = buildR2ImageKey(itemId, imageId, 'full');
    const thumbKey = buildR2ImageKey(itemId, imageId, 'thumb');
    await Promise.allSettled([
      this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: fullKey })),
      this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: thumbKey })),
    ]);
  }
}

export function createImageStorage(
  storageDir: string,
  env: NodeJS.ProcessEnv = process.env
): ImageStorage {
  const r2Config = resolveR2ConfigFromEnv(env);
  if (r2Config) {
    return new R2ImageStore(r2Config);
  }
  return new LocalImageStore(storageDir);
}
