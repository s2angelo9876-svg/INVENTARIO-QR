import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

async function setupImportAndLogin(client: ReturnType<typeof createTestClient>): Promise<string> {
  await client
    .post('/api/setup')
    .send({ adminPassword: 'AdminPassword123', pin: '1234' })
    .expect(204);
  const loginRes = await client
    .post('/api/admin/login')
    .send({ password: 'AdminPassword123' })
    .expect(204);
  const cookie = loginRes.headers['set-cookie']![0]!.split(';')[0]!;

  const preview = await client
    .post('/api/admin/import/preview')
    .set('Cookie', cookie)
    .attach('file', REAL_EXCEL_PATH)
    .expect(200);

  await client
    .post('/api/admin/import/commit')
    .set('Cookie', cookie)
    .send({ importId: preview.body.importId })
    .expect(200);

  return cookie;
}

async function makePngBuffer(width = 800, height = 600): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 120, g: 30, b: 40 },
    },
  })
    .png()
    .toBuffer();
}

describe('Hito 3: Ítems Admin, Búsqueda en Vivo e Imágenes Sharp', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-h3-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('filtra ítems sin tildes ni mayúsculas, pagina y calcula conteos de fotos', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app);
    try {
      const cookie = await setupImportAndLogin(client);

      const listAll = await client
        .get('/api/admin/items?page=1&pageSize=10')
        .set('Cookie', cookie);
      expect(listAll.status).toBe(200);
      expect(listAll.body.total).toBe(440);
      expect(listAll.body.items).toHaveLength(10);
      expect(listAll.body.counts).toEqual({ none: 440, partial: 0, complete: 0 });

      const searchXo = await client
        .get('/api/admin/items?q=laptop%20xo&pageSize=200')
        .set('Cookie', cookie);
      expect(searchXo.status).toBe(200);
      expect(searchXo.body.total).toBeGreaterThan(50);
      expect(
        searchXo.body.items.some(
          (i: { orden: number; codigoPatrimonial: string | null }) =>
            i.orden === 188 && i.codigoPatrimonial === '050000021750'
        )
      ).toBe(true);

      // Búsqueda sin tildes en campo OBSERVACIÓN ("PORTATIL" o "iniciación" / "automática" / "PORTÁTIL")
      const searchSeries = await client
        .get('/api/admin/items?q=af-mss915')
        .set('Cookie', cookie);
      expect(searchSeries.status).toBe(200);
      expect(searchSeries.body.total).toBe(1);
      expect(searchSeries.body.items[0].orden).toBe(440);
    } finally {
      close();
    }
  });

  it('obtiene detalle y actualiza campos con PATCH actualizando búsqueda', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app);
    try {
      const cookie = await setupImportAndLogin(client);

      const listRes = await client
        .get('/api/admin/items?q=301NDMT64187')
        .set('Cookie', cookie)
        .expect(200);
      const itemId = listRes.body.items[0].id as string;

      const detailRes = await client
        .get(`/api/admin/items/${itemId}`)
        .set('Cookie', cookie);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.orden).toBe(1);
      expect(detailRes.body.fields).toHaveLength(15);
      expect(JSON.stringify(detailRes.body.general)).not.toContain('21428947');

      const patchRes = await client
        .patch(`/api/admin/items/${itemId}`)
        .set('Cookie', cookie)
        .send({ fields: { OBSERVACIÓN: 'Revisión técnica aprobada' } });
      expect(patchRes.status).toBe(200);
      expect(
        patchRes.body.fields.find((f: { label: string }) => f.label === 'OBSERVACIÓN')?.value
      ).toBe('Revisión técnica aprobada');

      // Buscar sin tildes el nuevo texto
      const searchUpdated = await client
        .get('/api/admin/items?q=revision%20tecnica')
        .set('Cookie', cookie)
        .expect(200);
      expect(searchUpdated.body.total).toBe(1);
      expect(searchUpdated.body.items[0].id).toBe(itemId);

      expect(
        (await client.get('/api/admin/items/no-existe').set('Cookie', cookie)).status
      ).toBe(404);
    } finally {
      close();
    }
  });

  it('gestiona imágenes con sharp (EXIF rotate, WebP 1600/400), rechaza 415 atómico, 409 >4, reordena y elimina', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app);
    try {
      const cookie = await setupImportAndLogin(client);
      const listRes = await client
        .get('/api/admin/items?page=1&pageSize=1')
        .set('Cookie', cookie)
        .expect(200);
      const itemId = listRes.body.items[0].id as string;

      // JPEG grande 2000x1000 con orientación EXIF 6 (debe rotar a 1000x2000 y escalar max 1600 -> 800x1600)
      const rotatedJpeg = await sharp({
        create: {
          width: 2000,
          height: 1000,
          channels: 3,
          background: { r: 20, g: 90, b: 160 },
        },
      })
        .jpeg()
        .withMetadata({ orientation: 6 })
        .toBuffer();

      const upload1 = await client
        .post(`/api/admin/items/${itemId}/images`)
        .set('Cookie', cookie)
        .attach('images', rotatedJpeg, 'foto1.jpg');

      expect(upload1.status).toBe(201);
      expect(upload1.body.images).toHaveLength(1);
      const img1Id = upload1.body.images[0].id as string;

      const fullMeta = await sharp(
        fs.readFileSync(path.join(tmpDir, 'images', itemId, `${img1Id}.webp`))
      ).metadata();
      const thumbMeta = await sharp(
        fs.readFileSync(path.join(tmpDir, 'images', itemId, `${img1Id}_thumb.webp`))
      ).metadata();
      expect(fullMeta.format).toBe('webp');
      expect(fullMeta.width).toBe(800);
      expect(fullMeta.height).toBe(1600);
      expect(thumbMeta.format).toBe('webp');
      expect(thumbMeta.height).toBe(400);

      // Lote mixto (1 válida + 1 texto falso como .jpg) -> 415 y NO sube la válida
      const pngValid = await makePngBuffer(600, 600);
      const invalidBatch = await client
        .post(`/api/admin/items/${itemId}/images`)
        .set('Cookie', cookie)
        .attach('images', pngValid, 'ok.png')
        .attach('images', Buffer.from('not really a jpeg'), 'fake.jpg');
      expect(invalidBatch.status).toBe(415);

      const after415 = await client
        .get(`/api/admin/items/${itemId}`)
        .set('Cookie', cookie)
        .expect(200);
      expect(after415.body.images).toHaveLength(1);

      // Subir 3 más para llegar a 4/4
      const upload3 = await client
        .post(`/api/admin/items/${itemId}/images`)
        .set('Cookie', cookie)
        .attach('images', pngValid, 'foto2.png')
        .attach('images', pngValid, 'foto3.png')
        .attach('images', pngValid, 'foto4.png');
      expect(upload3.status).toBe(201);
      expect(upload3.body.images).toHaveLength(4);

      // Intentar subir una 5ta imagen -> 409 LIMITE_IMAGENES
      const overflow = await client
        .post(`/api/admin/items/${itemId}/images`)
        .set('Cookie', cookie)
        .attach('images', pngValid, 'foto5.png');
      expect(overflow.status).toBe(409);
      expect(overflow.body).toEqual({
        error: 'LIMITE_IMAGENES',
        max: 4,
        current: 4,
      });

      // Filtro photos=complete y conteos
      const completeList = await client
        .get('/api/admin/items?photos=complete')
        .set('Cookie', cookie)
        .expect(200);
      expect(completeList.body.total).toBe(1);
      expect(completeList.body.counts).toEqual({ none: 439, partial: 0, complete: 1 });

      // Reordenar imágenes (incluyendo validación 400 con duplicados/incompletos)
      const currentIds = upload3.body.images.map((img: { id: string }) => img.id) as string[];
      const dupOrder = await client
        .put(`/api/admin/items/${itemId}/images/order`)
        .set('Cookie', cookie)
        .send({ imageIds: [currentIds[0], currentIds[0], currentIds[1], currentIds[2]] });
      expect(dupOrder.status).toBe(400);

      const incompleteOrder = await client
        .put(`/api/admin/items/${itemId}/images/order`)
        .set('Cookie', cookie)
        .send({ imageIds: currentIds.slice(0, 2) });
      expect(incompleteOrder.status).toBe(400);

      const reversed = [...currentIds].reverse();
      const reorderRes = await client
        .put(`/api/admin/items/${itemId}/images/order`)
        .set('Cookie', cookie)
        .send({ imageIds: reversed });
      expect(reorderRes.status).toBe(200);
      expect(reorderRes.body.images.map((i: { id: string }) => i.id)).toEqual(reversed);

      // Rechazar eliminación con segmento tipo traversal
      const traversalDel = await client
        .delete(`/api/admin/items/${itemId}/images/..%2fsecret`)
        .set('Cookie', cookie);
      expect(traversalDel.status).toBe(404);

      // Eliminar una imagen -> 204 y borra archivos del disco, item pasa a partial
      const delRes = await client
        .delete(`/api/admin/items/${itemId}/images/${img1Id}`)
        .set('Cookie', cookie);
      expect(delRes.status).toBe(204);
      expect(fs.existsSync(path.join(tmpDir, 'images', itemId, `${img1Id}.webp`))).toBe(false);
      expect(fs.existsSync(path.join(tmpDir, 'images', itemId, `${img1Id}_thumb.webp`))).toBe(false);

      const partialList = await client
        .get('/api/admin/items?photos=partial')
        .set('Cookie', cookie)
        .expect(200);
      expect(partialList.body.total).toBe(1);
      expect(partialList.body.counts).toEqual({ none: 439, partial: 1, complete: 0 });
    } finally {
      close();
    }
  });
});
