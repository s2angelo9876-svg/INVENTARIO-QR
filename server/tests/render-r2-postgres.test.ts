import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { S3Client } from '@aws-sdk/client-s3';
import type { Pool, PoolClient, QueryResult } from 'pg';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { PostgresDatabase } from '../src/db/postgresDatabase.js';
import { parseExcelBuffer } from '../src/services/excelImporter.js';
import {
  R2ImageStore,
  buildR2ImageKey,
  resolveR2ConfigFromEnv,
} from '../src/services/r2ImageStore.js';
import { createTestClient } from './helpers/httpClient.js';

const REAL_EXCEL_PATH = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  'data',
  'MI_INVENTARIO_2025-DICIEMBRE.xlsx'
);

async function makeTestPng(color: { r: number; g: number; b: number }): Promise<Buffer> {
  return sharp({
    create: {
      width: 64,
      height: 48,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();
}

function createInMemoryS3Mock() {
  const objects = new Map<string, { body: Buffer; contentType?: string; cacheControl?: string }>();
  const sentCommands: Array<{ name: string; input: Record<string, unknown> }> = [];

  const send = vi.fn(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
    const cmdName = command.constructor.name;
    sentCommands.push({ name: cmdName, input: command.input });

    if (cmdName === 'PutObjectCommand') {
      const key = String(command.input.Key);
      const body = Buffer.from(command.input.Body as Uint8Array);
      objects.set(key, {
        body,
        contentType: command.input.ContentType as string | undefined,
        cacheControl: command.input.CacheControl as string | undefined,
      });
      return {};
    }

    if (cmdName === 'GetObjectCommand') {
      const key = String(command.input.Key);
      const found = objects.get(key);
      if (!found) {
        const err = new Error('NoSuchKey') as Error & { name: string; $metadata?: { httpStatusCode: number } };
        err.name = 'NoSuchKey';
        err.$metadata = { httpStatusCode: 404 };
        throw err;
      }
      return {
        Body: {
          transformToByteArray: async () => new Uint8Array(found.body),
        },
      };
    }

    if (cmdName === 'DeleteObjectCommand') {
      const key = String(command.input.Key);
      objects.delete(key);
      return {};
    }

    throw new Error(`Comando S3 no soportado en mock: ${cmdName}`);
  });

  return {
    client: { send } as unknown as S3Client,
    objects,
    sentCommands,
    send,
  };
}

describe('Render + Cloudflare R2 + Neon PostgreSQL', () => {
  let tmpDir: string;
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'ALLOW_REMOTE_SETUP',
    'TRUST_PROXY',
    'COOKIE_SECURE',
    'PUBLIC_URL',
    'RAILWAY_PUBLIC_DOMAIN',
    'RAILWAY_ENVIRONMENT',
    'RENDER',
    'RENDER_EXTERNAL_URL',
    'R2_ACCOUNT_ID',
    'R2_ENDPOINT',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET_NAME',
  ];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-render-r2-'));
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('detecta RENDER y RENDER_EXTERNAL_URL para cookies Secure y URL sugerida de QR', async () => {
    process.env.ALLOW_REMOTE_SETUP = 'true';
    process.env.RENDER = 'true';
    process.env.RENDER_EXTERNAL_URL = 'https://inventario-qr-bandera.onrender.com';

    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app, '198.51.100.25');
    try {
      const setupRes = await client
        .post('/api/setup')
        .send({ adminPassword: 'RenderAdmin2026!', pin: '2468' });
      expect(setupRes.status).toBe(204);

      const loginRes = await client
        .post('/api/admin/login')
        .send({ password: 'RenderAdmin2026!' });
      expect(loginRes.status).toBe(204);

      const setCookie = loginRes.headers['set-cookie']?.[0] ?? '';
      expect(setCookie).toContain('Secure');
      expect(setCookie).toContain('HttpOnly');

      const cookiePair = setCookie.split(';')[0];
      const netRes = await client.get('/api/admin/network').set('Cookie', cookiePair);
      expect(netRes.status).toBe(200);
      expect(netRes.body.suggestedUrl).toBe('https://inventario-qr-bandera.onrender.com/');
      expect(netRes.body.addresses).toEqual([]);
    } finally {
      await close();
    }
  });

  it('resuelve configuración R2 desde variables de entorno y realiza rollback ante fallo parcial', async () => {
    expect(resolveR2ConfigFromEnv({})).toBeNull();

    const resolved = resolveR2ConfigFromEnv({
      R2_ACCOUNT_ID: 'acc123456',
      R2_ACCESS_KEY_ID: 'key-id',
      R2_SECRET_ACCESS_KEY: 'secret-key',
      R2_BUCKET_NAME: 'inventario-fotos',
    });
    expect(resolved).toEqual({
      endpoint: 'https://acc123456.r2.cloudflarestorage.com',
      bucket: 'inventario-fotos',
      accessKeyId: 'key-id',
      secretAccessKey: 'secret-key',
    });

    const explicit = resolveR2ConfigFromEnv({
      R2_ENDPOINT: 'https://custom.r2.example.com',
      R2_ACCESS_KEY_ID: 'key-id',
      R2_SECRET_ACCESS_KEY: 'secret-key',
      R2_BUCKET_NAME: 'inventario-fotos',
    });
    expect(explicit?.endpoint).toBe('https://custom.r2.example.com');

    // Simular fallo en el segundo lote para validar rollback
    const s3 = createInMemoryS3Mock();
    let putCount = 0;
    s3.send.mockImplementation(async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      const cmdName = command.constructor.name;
      if (cmdName === 'PutObjectCommand') {
        putCount += 1;
        if (putCount === 3) {
          throw new Error('R2 write failure');
        }
        s3.objects.set(String(command.input.Key), {
          body: Buffer.from(command.input.Body as Uint8Array),
        });
        return {};
      }
      if (cmdName === 'DeleteObjectCommand') {
        s3.objects.delete(String(command.input.Key));
        return {};
      }
      return {};
    });

    const store = new R2ImageStore(resolved!, s3.client);
    await expect(
      store.writeBatch('item-1', [
        { id: 'img-a', full: Buffer.from('full-a'), thumb: Buffer.from('thumb-a') },
        { id: 'img-b', full: Buffer.from('full-b'), thumb: Buffer.from('thumb-b') },
      ])
    ).rejects.toThrow('R2 write failure');

    // Las claves subidas del primer elemento deben haberse revertido
    expect(s3.objects.size).toBe(0);
    expect(await store.readImage('item-1', 'img-a', 'full')).toBeNull();
  });

  it('sube, sirve tras autenticación y elimina imágenes usando R2ImageStore end-to-end', async () => {
    const s3 = createInMemoryS3Mock();
    const r2Store = new R2ImageStore(
      {
        endpoint: 'https://acc123.r2.cloudflarestorage.com',
        bucket: 'inventario-qr-fotos',
        accessKeyId: 'test-key',
        secretAccessKey: 'test-secret',
      },
      s3.client
    );

    const { app, db, imageStore, close } = createApp({
      storageDir: tmpDir,
      imageStore: r2Store,
    });
    expect(imageStore.mode).toBe('r2');

    const client = createTestClient(app, '127.0.0.1');
    try {
      await client.post('/api/setup').send({ adminPassword: 'AdminR2Test2026!', pin: '1234' });
      const loginRes = await client
        .post('/api/admin/login')
        .send({ password: 'AdminR2Test2026!' });
      const adminCookie = (loginRes.headers['set-cookie']?.[0] ?? '').split(';')[0];

      const excelBuf = fs.readFileSync(REAL_EXCEL_PATH);
      const parsed = await parseExcelBuffer(excelBuf);
      await db.commitImport(parsed);

      const listRes = await client
        .get('/api/admin/items?page=1&pageSize=1')
        .set('Cookie', adminCookie);
      const itemId = listRes.body.items[0].id as string;

      const png = await makeTestPng({ r: 24, g: 92, b: 160 });
      const uploadRes = await client
        .post(`/api/admin/items/${itemId}/images`)
        .set('Cookie', adminCookie)
        .attach('images', png, 'foto-r2.png');
      expect(uploadRes.status).toBe(201);
      expect(uploadRes.body.images).toHaveLength(1);

      const imageId = uploadRes.body.images[0].id as string;
      const fullKey = buildR2ImageKey(itemId, imageId, 'full');
      const thumbKey = buildR2ImageKey(itemId, imageId, 'thumb');

      expect(s3.objects.has(fullKey)).toBe(true);
      expect(s3.objects.has(thumbKey)).toBe(true);
      expect(s3.objects.get(fullKey)?.contentType).toBe('image/webp');

      // Sin cookie debe responder 401
      const unauthImg = await client.get(`/api/images/${imageId}?size=full`);
      expect(unauthImg.status).toBe(401);

      // Con cookie admin sirve el WebP desde R2
      const fullRes = await client
        .get(`/api/images/${imageId}?size=full`)
        .set('Cookie', adminCookie);
      expect(fullRes.status).toBe(200);
      expect(fullRes.headers['content-type']).toContain('image/webp');
      expect(Buffer.isBuffer(fullRes.body)).toBe(true);
      expect(fullRes.body.length).toBeGreaterThan(20);

      const thumbRes = await client
        .get(`/api/images/${imageId}?size=thumb`)
        .set('Cookie', adminCookie);
      expect(thumbRes.status).toBe(200);
      expect(thumbRes.headers['content-type']).toContain('image/webp');

      // Eliminar imagen borra también de R2
      const delRes = await client
        .delete(`/api/admin/items/${itemId}/images/${imageId}`)
        .set('Cookie', adminCookie);
      expect(delRes.status).toBe(204);
      expect(s3.objects.has(fullKey)).toBe(false);
      expect(s3.objects.has(thumbKey)).toBe(false);
    } finally {
      await close();
    }
  });

  it('inicializa esquema y protege transacciones críticas en PostgresDatabase (Neon)', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const queryImpl = vi.fn(
      async (sql: string, params?: unknown[]): Promise<QueryResult<Record<string, unknown>>> => {
        const cleanSql = sql.replace(/\s+/g, ' ').trim();
        queries.push({ sql: cleanSql, params });

        if (cleanSql.startsWith('SELECT value FROM settings')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult<Record<string, unknown>>;
        }
        if (cleanSql.startsWith('SELECT id FROM items WHERE id = $1 FOR UPDATE')) {
          return { rows: [{ id: 'item-pg-1' }], rowCount: 1 } as unknown as QueryResult<
            Record<string, unknown>
          >;
        }
        if (cleanSql.startsWith('SELECT COUNT(*) AS cnt FROM item_images WHERE item_id = $1')) {
          return { rows: [{ cnt: '3' }], rowCount: 1 } as unknown as QueryResult<
            Record<string, unknown>
          >;
        }
        if (cleanSql.startsWith('SELECT * FROM items WHERE codigo_patrimonial = $1')) {
          return {
            rows: [
              {
                id: 'item-pg-1',
                orden: 1,
                codigo_patrimonial: '740805000001',
                denominacion: 'COMPUTADORA PERSONAL',
                marca: 'HP',
                modelo: 'ProDesk',
                tipo: '',
                color: 'NEGRO',
                serie: 'ABC123',
                ancho: '',
                largo: '',
                alto: '',
                otros: '',
                situacion: 'U',
                estado: 'B',
                observacion: '',
                fields_json: JSON.stringify([{ label: 'DENOMINACIÓN', value: 'COMPUTADORA PERSONAL' }]),
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult<Record<string, unknown>>;
        }
        return { rows: [], rowCount: 0 } as unknown as QueryResult<Record<string, unknown>>;
      }
    );

    const mockClient = {
      query: queryImpl,
      release: vi.fn(),
    } as unknown as PoolClient;

    const mockPool = {
      query: queryImpl,
      connect: vi.fn(async () => mockClient),
      end: vi.fn(async () => undefined),
    } as unknown as Pool;

    const pgDb = new PostgresDatabase(
      'postgresql://user:pass@ep-demo.us-east-1.aws.neon.tech/neondb?sslmode=require',
      tmpDir,
      mockPool
    );

    expect(pgDb.engine).toBe('postgres');

    await pgDb.init();
    expect(queries.some((q) => q.sql.includes('CREATE TABLE IF NOT EXISTS items'))).toBe(true);
    expect(queries.some((q) => q.sql.includes('CREATE TABLE IF NOT EXISTS item_images'))).toBe(
      true
    );

    const saved = await pgDb.saveInitialCredentials('hash-admin', 'hash-pin');
    expect(saved).toBe(true);
    expect(queries.some((q) => q.sql.includes('LOCK TABLE settings IN EXCLUSIVE MODE'))).toBe(true);

    // Con 3 imágenes actuales, intentar añadir 2 debe fallar atómicamente con LIMIT
    const limitResult = await pgDb.addItemImages('item-pg-1', ['i4', 'i5'], 4);
    expect(limitResult).toEqual({ ok: false, reason: 'LIMIT', current: 3 });

    const found = await pgDb.findPublicItem('740805000001');
    expect(found?.codigoPatrimonial).toBe('740805000001');
    expect(found?.denominacion).toBe('COMPUTADORA PERSONAL');

    await pgDb.close();
    expect(mockPool.end).toHaveBeenCalledTimes(1);
  });
});
