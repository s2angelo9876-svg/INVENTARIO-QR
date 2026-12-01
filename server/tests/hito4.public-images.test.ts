import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestClient } from './helpers/httpClient.js';

const REAL_EXCEL_PATH = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  'data',
  'MI_INVENTARIO_2025-DICIEMBRE.xlsx'
);

async function setupSeedAndImage(app: Express) {
  const adminClient = createTestClient(app, '127.0.0.1');
  await adminClient
    .post('/api/setup')
    .send({ adminPassword: 'AdminPassword123', pin: '0420' })
    .expect(204);
  const loginRes = await adminClient
    .post('/api/admin/login')
    .send({ password: 'AdminPassword123' })
    .expect(204);
  const adminCookie = loginRes.headers['set-cookie']![0]!.split(';')[0]!;

  const preview = await adminClient
    .post('/api/admin/import/preview')
    .set('Cookie', adminCookie)
    .attach('file', REAL_EXCEL_PATH)
    .expect(200);
  await adminClient
    .post('/api/admin/import/commit')
    .set('Cookie', adminCookie)
    .send({ importId: preview.body.importId })
    .expect(200);

  const list188 = await adminClient
    .get('/api/admin/items?q=050000021750')
    .set('Cookie', adminCookie)
    .expect(200);
  const item188Id = list188.body.items[0].id as string;

  const png = await sharp({
    create: {
      width: 900,
      height: 600,
      channels: 3,
      background: { r: 10, g: 80, b: 140 },
    },
  })
    .png()
    .toBuffer();

  const uploadRes = await adminClient
    .post(`/api/admin/items/${item188Id}/images`)
    .set('Cookie', adminCookie)
    .attach('images', png, 'xo.png')
    .expect(201);

  return {
    adminCookie,
    item188Id,
    imageId: uploadRes.body.images[0].id as string,
  };
}

describe('Hito 4: Búsqueda Pública, PIN, Bloqueo 429 e Imágenes Protegidas', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-h4-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('valida entrada, protege existencia de ítems tras el PIN, busca por orden y código de 12 dígitos y gestiona pub_session/logout', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app, '192.168.1.25');
    try {
      await setupSeedAndImage(app);

      // Validación 400
      const emptyItem = await client
        .post('/api/public/lookup')
        .send({ item: '   ', pin: '0420' });
      expect(emptyItem.status).toBe(400);
      expect(emptyItem.body.error).toBe('VALIDACION');

      const badPinFormat = await client
        .post('/api/public/lookup')
        .send({ item: '1', pin: 'abcd' });
      expect(badPinFormat.status).toBe(400);

      // PIN incorrecto con ítem inexistente -> 401 (nunca 404 antes de validar PIN)
      const wrongPinUnknownItem = await client
        .post('/api/public/lookup')
        .send({ item: '99999', pin: '9999' });
      expect(wrongPinUnknownItem.status).toBe(401);
      expect(wrongPinUnknownItem.body.error).toBe('PIN_INCORRECTO');

      // Sin PIN y sin pub_session -> 401
      const noPin = await client
        .post('/api/public/lookup')
        .send({ item: '1' });
      expect(noPin.status).toBe(401);

      // Búsqueda por código patrimonial de 12 dígitos con cero inicial
      const byCode = await client
        .post('/api/public/lookup')
        .send({ item: '050000021750', pin: '0420' });
      expect(byCode.status).toBe(200);
      expect(byCode.body.item.orden).toBe(188);
      expect(byCode.body.item.codigoPatrimonial).toBe('050000021750');
      expect(byCode.body.item.images).toHaveLength(1);
      expect(JSON.stringify(byCode.body.item.general)).not.toContain('21428947');

      const setCookie = byCode.headers['set-cookie']![0]!;
      expect(setCookie).toContain('pub_session=');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Strict');
      expect(setCookie).not.toContain('Secure');
      const pubCookie = setCookie.split(';')[0]!;

      // Búsqueda posterior por orden sin enviar PIN usando pub_session
      const byOrder = await client
        .post('/api/public/lookup')
        .set('Cookie', pubCookie)
        .send({ item: '440' });
      expect(byOrder.status).toBe(200);
      expect(byOrder.body.item.orden).toBe(440);
      expect(byOrder.body.item.denominacion).toBe('LAPTOP');

      // Ítem inexistente con sesión válida -> 404
      const notFound = await client
        .post('/api/public/lookup')
        .set('Cookie', pubCookie)
        .send({ item: '99999' });
      expect(notFound.status).toBe(404);
      expect(notFound.body.error).toBe('ITEM_NO_ENCONTRADO');

      // Logout público invalida sesión
      const logoutRes = await client
        .post('/api/public/logout')
        .set('Cookie', pubCookie);
      expect(logoutRes.status).toBe(204);

      const afterLogout = await client
        .post('/api/public/lookup')
        .set('Cookie', pubCookie)
        .send({ item: '1' });
      expect(afterLogout.status).toBe(401);
    } finally {
      close();
    }
  });

  it('bloquea con 429 tras 5 intentos de PIN fallidos por IP incluso enviando luego el PIN correcto', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const attacker = createTestClient(app, '192.168.1.99');
    const otherUser = createTestClient(app, '192.168.1.100');
    try {
      await setupSeedAndImage(app);

      for (let i = 0; i < 5; i += 1) {
        const res = await attacker
          .post('/api/public/lookup')
          .send({ item: '1', pin: `111${i}` });
        expect(res.status).toBe(401);
      }

      const blocked = await attacker
        .post('/api/public/lookup')
        .send({ item: '1', pin: '0420' });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error).toBe('DEMASIADOS_INTENTOS');
      expect(typeof blocked.body.retryAfterSeconds).toBe('number');

      // Otra IP no queda bloqueada
      const otherRes = await otherUser
        .post('/api/public/lookup')
        .send({ item: '1', pin: '0420' });
      expect(otherRes.status).toBe(200);
    } finally {
      close();
    }
  });

  it('aplica limitador general de 60 req/min por IP en POST /api/public/lookup', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app, '192.168.1.77');
    try {
      await setupSeedAndImage(app);
      const loginPublic = await client
        .post('/api/public/lookup')
        .send({ item: '1', pin: '0420' })
        .expect(200);
      const pubCookie = loginPublic.headers['set-cookie']![0]!.split(';')[0]!;

      // 59 más con pub_session (total 60 en la ventana de 1 min)
      for (let i = 0; i < 59; i += 1) {
        const res = await client
          .post('/api/public/lookup')
          .set('Cookie', pubCookie)
          .send({ item: '1' });
        expect(res.status).toBe(200);
      }

      const rateLimited = await client
        .post('/api/public/lookup')
        .set('Cookie', pubCookie)
        .send({ item: '1' });
      expect(rateLimited.status).toBe(429);
      expect(rateLimited.body.error).toBe('DEMASIADOS_INTENTOS');
    } finally {
      close();
    }
  });

  it('sirve imágenes WebP protegidas por pub_session o admin_session y rechaza 401/400/404', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app, '192.168.1.33');
    try {
      const { adminCookie, imageId } = await setupSeedAndImage(app);

      expect((await client.get(`/api/images/${imageId}`)).status).toBe(401);

      const lookupRes = await client
        .post('/api/public/lookup')
        .send({ item: '188', pin: '0420' })
        .expect(200);
      const pubCookie = lookupRes.headers['set-cookie']![0]!.split(';')[0]!;

      const thumbRes = await client
        .get(`/api/images/${imageId}?size=thumb`)
        .set('Cookie', pubCookie);
      expect(thumbRes.status).toBe(200);
      expect(thumbRes.headers['content-type']).toContain('image/webp');
      expect(thumbRes.headers['cache-control']).toContain('private');
      const thumbMeta = await sharp(thumbRes.body).metadata();
      expect(thumbMeta.format).toBe('webp');
      expect(thumbMeta.width).toBe(400);

      // Token público enviado como admin_session debe rechazarse con 401
      const pubTokenValue = pubCookie.split('=')[1]!;
      expect(
        (
          await client
            .get(`/api/images/${imageId}`)
            .set('Cookie', `admin_session=${pubTokenValue}`)
        ).status
      ).toBe(401);

      const fullRes = await client
        .get(`/api/images/${imageId}?size=full`)
        .set('Cookie', adminCookie);
      expect(fullRes.status).toBe(200);
      const fullMeta = await sharp(fullRes.body).metadata();
      expect(fullMeta.width).toBe(900);

      expect(
        (
          await client
            .get(`/api/images/${imageId}?size=gigante`)
            .set('Cookie', pubCookie)
        ).status
      ).toBe(400);

      expect(
        (
          await client
            .get('/api/images/non-existent-id')
            .set('Cookie', pubCookie)
        ).status
      ).toBe(404);
    } finally {
      close();
    }
  });
});
