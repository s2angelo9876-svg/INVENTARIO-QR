import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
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

async function setupAndLoginAdmin(client: ReturnType<typeof createTestClient>): Promise<string> {
  await client
    .post('/api/setup')
    .send({ adminPassword: 'AdminPassword123', pin: '1234' })
    .expect(204);
  const loginRes = await client
    .post('/api/admin/login')
    .send({ password: 'AdminPassword123' })
    .expect(204);
  return loginRes.headers['set-cookie']![0]!.split(';')[0]!;
}

describe('Hito 2: Importador ExcelJS y Metadatos', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-h2-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('devuelve null en GET /api/public/meta antes de importar y exige auth admin en import', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app);
    try {
      const metaRes = await client.get('/api/public/meta');
      expect(metaRes.status).toBe(200);
      expect(metaRes.body).toBeNull();

      const unauthPreview = await client.post('/api/admin/import/preview');
      expect(unauthPreview.status).toBe(401);

      const unauthCommit = await client.post('/api/admin/import/commit').send({ importId: 'x' });
      expect(unauthCommit.status).toBe(401);
    } finally {
      close();
    }
  });

  it('rechaza archivos faltantes o inválidos en preview y importId desconocido en commit', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app);
    try {
      const cookie = await setupAndLoginAdmin(client);

      const noFile = await client
        .post('/api/admin/import/preview')
        .set('Cookie', cookie);
      expect(noFile.status).toBe(400);

      const badFile = await client
        .post('/api/admin/import/preview')
        .set('Cookie', cookie)
        .attach('file', Buffer.from('not-an-xlsx'), 'fake.xlsx');
      expect(badFile.status).toBe(400);

      const badCommit = await client
        .post('/api/admin/import/commit')
        .set('Cookie', cookie)
        .send({ importId: 'non-existent-id' });
      expect(badCommit.status).toBe(404);

      const hiddenSheet = await client
        .post('/api/admin/import/preview')
        .set('Cookie', cookie)
        .field('sheet', 'Hoja5')
        .attach('file', REAL_EXCEL_PATH);
      expect(hiddenSheet.status).toBe(400);
    } finally {
      close();
    }
  });

  it('cumple todos los criterios de aceptación con el Excel real y reimportación idempotente', async () => {
    const { app, db, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app);
    try {
      const cookie = await setupAndLoginAdmin(client);

      const previewRes = await client
        .post('/api/admin/import/preview')
        .set('Cookie', cookie)
        .attach('file', REAL_EXCEL_PATH);

      expect(previewRes.status).toBe(200);
      expect(previewRes.body.sheet).toBe('Hoja1');
      expect(previewRes.body.sheets).toEqual([
        { name: 'Hoja1', hidden: false },
        { name: 'Hoja5', hidden: true },
      ]);
      expect(previewRes.body.headerRow).toBe(16);
      expect(previewRes.body.itemCount).toBe(440);
      expect(previewRes.body.sample).toHaveLength(5);

      const colLabels = previewRes.body.columns.map((c: { label: string }) => c.label);
      expect(colLabels).toEqual([
        'N° DE ORDEN',
        'CÓDIGO PATRIMONIAL',
        'DENOMINACIÓN',
        'MARCA',
        'MODELO',
        'TIPO',
        'COLOR',
        'SERIE',
        'ANCHO (cm)',
        'LARGO (cm)',
        'ALTO (cm)',
        'OTROS',
        'SITUACIÓN',
        'ESTADO DE CONSERVACIÓN',
        'OBSERVACIÓN',
      ]);

      const generalText = JSON.stringify(previewRes.body.general);
      expect(generalText).not.toContain('21428947');
      expect(generalText).not.toMatch(/\bDNI\b/i);
      expect(previewRes.body.general).toEqual(
        expect.arrayContaining([
          { label: 'I.E.', value: 'BANDERA DEL PERÚ' },
          { label: 'Ubicación física', value: 'AULA INNOVACIÓN PEDAGÓGICA' },
        ])
      );

      const commit1 = await client
        .post('/api/admin/import/commit')
        .set('Cookie', cookie)
        .send({ importId: previewRes.body.importId });
      expect(commit1.status).toBe(200);
      expect(commit1.body).toMatchObject({
        created: 440,
        updated: 0,
        unchanged: 0,
        totalItems: 440,
      });

      const metaRes = await client.get('/api/public/meta');
      expect(metaRes.status).toBe(200);
      expect(metaRes.body).toEqual({
        title: 'INVENTARIO PATRIMONIAL 2025',
        entity: 'UNIDAD DE GESTIÓN EDUCATIVA LOCAL DE PISCO',
        institution: 'BANDERA DEL PERÚ',
      });

      const allItems = db.sqlite
        .prepare('SELECT * FROM items ORDER BY orden ASC')
        .all() as Array<{
          id: string;
          orden: number;
          codigo_patrimonial: string | null;
          denominacion: string;
          marca: string;
          modelo: string;
          tipo: string;
          serie: string;
          situacion: string;
          estado: string;
          observacion: string;
        }>;
      expect(allItems).toHaveLength(440);

      const noCodeItems = allItems.filter((item) => item.codigo_patrimonial === null);
      expect(noCodeItems).toHaveLength(17);

      const item1 = allItems.find((item) => item.orden === 1)!;
      expect(item1.codigo_patrimonial).toBe('803700121561');
      expect(item1.denominacion).toBe('MONITOR');
      expect(item1.marca).toBe('LG');
      expect(item1.modelo).toBe('E19518Z');
      expect(item1.serie).toBe('301NDMT64187');
      expect(item1.situacion).toBe('USO');
      expect(item1.estado).toBe('BUENO');

      const item188 = allItems.find((item) => item.orden === 188)!;
      expect(item188.denominacion).toBe('LAPTOP XO 1.5');
      expect(item188.codigo_patrimonial).toBe('050000021750');

      const item440 = allItems.find((item) => item.orden === 440)!;
      expect(item440.denominacion).toBe('LAPTOP');
      expect(item440.marca).toBe('HP');
      expect(item440.codigo_patrimonial).toBeNull();
      expect(item440.tipo).toBe('PORTATIL');
      expect(item440.serie).toBe('AF-MSS915');
      expect(item440.observacion).toBe(
        'Procesador Corei5-8250\nMemoria 4Gb de RAM\nDisco Duro 256Gb'
      );

      // Asociar imágenes de prueba a ítem con código (188) y sin código (440)
      db.sqlite
        .prepare('INSERT INTO item_images (id, item_id, sort_order, created_at) VALUES (?, ?, ?, ?)')
        .run('img-188', item188.id, 0, Date.now());
      db.sqlite
        .prepare('INSERT INTO item_images (id, item_id, sort_order, created_at) VALUES (?, ?, ?, ?)')
        .run('img-440', item440.id, 0, Date.now());

      // Reimportar por segunda vez
      const preview2 = await client
        .post('/api/admin/import/preview')
        .set('Cookie', cookie)
        .attach('file', REAL_EXCEL_PATH);
      expect(preview2.status).toBe(200);

      const commit2 = await client
        .post('/api/admin/import/commit')
        .set('Cookie', cookie)
        .send({ importId: preview2.body.importId });
      expect(commit2.status).toBe(200);
      expect(commit2.body).toMatchObject({
        created: 0,
        updated: 0,
        unchanged: 440,
        totalItems: 440,
      });

      const imagesAfter = db.sqlite
        .prepare('SELECT id, item_id FROM item_images ORDER BY id ASC')
        .all() as Array<{ id: string; item_id: string }>;
      expect(imagesAfter).toEqual([
        { id: 'img-188', item_id: item188.id },
        { id: 'img-440', item_id: item440.id },
      ]);

      // Actualizar registro existente conservando item_images
      const wbMod = new ExcelJS.Workbook();
      await wbMod.xlsx.readFile(REAL_EXCEL_PATH);
      const wsMod = wbMod.getWorksheet('Hoja1')!;
      wsMod.getRow(18 + 188).getCell(15).value = 'Actualizado en reimportación';
      const modBuffer = Buffer.from(await wbMod.xlsx.writeBuffer());

      const previewMod = await client
        .post('/api/admin/import/preview')
        .set('Cookie', cookie)
        .attach('file', modBuffer, 'modified.xlsx')
        .expect(200);
      const commitMod = await client
        .post('/api/admin/import/commit')
        .set('Cookie', cookie)
        .send({ importId: previewMod.body.importId })
        .expect(200);
      expect(commitMod.body).toMatchObject({
        created: 0,
        updated: 1,
        unchanged: 439,
        totalItems: 440,
      });

      const imagesAfterUpdate = db.sqlite
        .prepare('SELECT id, item_id FROM item_images ORDER BY id ASC')
        .all() as Array<{ id: string; item_id: string }>;
      expect(imagesAfterUpdate).toEqual([
        { id: 'img-188', item_id: item188.id },
        { id: 'img-440', item_id: item440.id },
      ]);
    } finally {
      close();
    }
  });

  it('usa cabecera fallback cuando no existe N° DE ORDEN y permite keyColumn', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app);
    try {
      const cookie = await setupAndLoginAdmin(client);

      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Inventario');
      ws.addRow(['Titulo']);
      ws.addRow(['CODIGO', 'NOMBRE', 'MARCA', 'SERIE']);
      ws.addRow(['000000000001', 'PROYECTOR', 'EPSON', 'SN-01']);
      ws.addRow(['000000000002', 'IMPRESORA', 'CANON', 'SN-02']);
      const buffer = Buffer.from(await wb.xlsx.writeBuffer());

      const previewRes = await client
        .post('/api/admin/import/preview')
        .set('Cookie', cookie)
        .field('keyColumn', 'CODIGO')
        .attach('file', buffer, 'fallback.xlsx');

      expect(previewRes.status).toBe(200);
      expect(previewRes.body.headerRow).toBe(2);
      expect(previewRes.body.itemCount).toBe(2);
      expect(previewRes.body.sample[0].codigoPatrimonial).toBe('000000000001');
      expect(previewRes.body.sample[0].denominacion).toBe('PROYECTOR');
    } finally {
      close();
    }
  });
});
