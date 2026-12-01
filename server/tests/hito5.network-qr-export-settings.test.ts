import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { extractLanAddresses } from '../src/utils/network.js';
import { createTestClient } from './helpers/httpClient.js';

const REAL_EXCEL_PATH = path.resolve(
  import.meta.dirname,
  '..',
  '..',
  'data',
  'MI_INVENTARIO_2025-DICIEMBRE.xlsx'
);

async function setupAndLogin(app: ReturnType<typeof createApp>['app']) {
  const client = createTestClient(app, '127.0.0.1');
  await client
    .post('/api/setup')
    .send({ adminPassword: 'AdminPassword123', pin: '1234' })
    .expect(204);
  const loginRes = await client
    .post('/api/admin/login')
    .send({ password: 'AdminPassword123' })
    .expect(204);
  const cookie = loginRes.headers['set-cookie']![0]!.split(';')[0]!;
  return { client, cookie };
}

async function makePngBuffer(): Promise<Buffer> {
  return sharp({
    create: { width: 200, height: 200, channels: 3, background: { r: 30, g: 60, b: 90 } },
  })
    .png()
    .toBuffer();
}

describe('Hito 5: Red LAN, QR, Exportación Excel y Ajustes', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-h5-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('ordena interfaces IPv4 externas prefiriendo Wi-Fi/WLAN y excluyendo loopback/virtuales', () => {
    const result = extractLanAddresses({
      Loopback: [
        { address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00', internal: true, cidr: '127.0.0.1/8' },
      ],
      'vEthernet (WSL)': [
        { address: '172.20.0.1', netmask: '255.255.240.0', family: 'IPv4', mac: '00', internal: false, cidr: '172.20.0.1/20' },
      ],
      Ethernet: [
        { address: '192.168.10.20', netmask: '255.255.255.0', family: 'IPv4', mac: '00', internal: false, cidr: '192.168.10.20/24' },
      ],
      'Wi-Fi': [
        { address: 'fe80::1', netmask: 'ffff::', family: 'IPv6', mac: '00', internal: false, cidr: 'fe80::1/64', scopeid: 1 },
        { address: '192.168.1.45', netmask: '255.255.255.0', family: 'IPv4', mac: '00', internal: false, cidr: '192.168.1.45/24' },
      ],
    });

    expect(result.map((r) => r.iface)).toEqual(['Wi-Fi', 'Ethernet', 'vEthernet (WSL)']);
    expect(result[0]!.address).toBe('192.168.1.45');
  });

  it('requiere auth admin y actualiza PIN y contraseña correctamente', async () => {
    const { app, close } = createApp({ storageDir: tmpDir, port: 3100 });
    try {
      const unauthClient = createTestClient(app);
      expect((await unauthClient.get('/api/admin/network')).status).toBe(401);
      expect((await unauthClient.get('/api/admin/qr?url=http://127.0.0.1:3000/')).status).toBe(401);
      expect((await unauthClient.get('/api/admin/export')).status).toBe(401);
      expect((await unauthClient.put('/api/admin/settings/pin').send({ pin: '9999' })).status).toBe(401);
      expect((await unauthClient.put('/api/admin/settings/password').send({ currentPassword: 'a', newPassword: 'b' })).status).toBe(401);

      const { client, cookie } = await setupAndLogin(app);

      // Cambio de PIN
      expect(
        (
          await client
            .put('/api/admin/settings/pin')
            .set('Cookie', cookie)
            .send({ pin: 'abc' })
        ).status
      ).toBe(400);

      await client
        .put('/api/admin/settings/pin')
        .set('Cookie', cookie)
        .send({ pin: '0099' })
        .expect(204);

      const pubClient = createTestClient(app, '192.168.1.70');
      const oldPinLookup = await pubClient
        .post('/api/public/lookup')
        .send({ item: '1', pin: '1234' });
      expect(oldPinLookup.status).toBe(401);

      // Cambio de contraseña admin
      const badCurrent = await client
        .put('/api/admin/settings/password')
        .set('Cookie', cookie)
        .send({ currentPassword: 'WrongPassword', newPassword: 'NewPassword456' });
      expect(badCurrent.status).toBe(401);

      const shortNew = await client
        .put('/api/admin/settings/password')
        .set('Cookie', cookie)
        .send({ currentPassword: 'AdminPassword123', newPassword: 'short' });
      expect(shortNew.status).toBe(400);

      await client
        .put('/api/admin/settings/password')
        .set('Cookie', cookie)
        .send({ currentPassword: 'AdminPassword123', newPassword: 'NewPassword456' })
        .expect(204);

      await client
        .post('/api/admin/login')
        .send({ password: 'NewPassword456' })
        .expect(204);
    } finally {
      close();
    }
  });

  it('expone GET /api/admin/network y genera QR PNG y SVG validando protocolo http/https', async () => {
    const { app, close } = createApp({ storageDir: tmpDir, port: 3100 });
    try {
      const { client, cookie } = await setupAndLogin(app);

      const netRes = await client
        .get('/api/admin/network')
        .set('Cookie', cookie);
      expect(netRes.status).toBe(200);
      expect(netRes.body.port).toBe(3100);
      expect(Array.isArray(netRes.body.addresses)).toBe(true);
      expect(netRes.body.suggestedUrl).toMatch(/^http:\/\/.+:3100\/$/);

      const badUrl = await client
        .get('/api/admin/qr?url=javascript:alert(1)&format=png')
        .set('Cookie', cookie);
      expect(badUrl.status).toBe(400);

      const badFmt = await client
        .get('/api/admin/qr?url=http://192.168.1.5:3100/&format=pdf')
        .set('Cookie', cookie);
      expect(badFmt.status).toBe(400);

      const pngRes = await client
        .get('/api/admin/qr?url=http://192.168.1.5:3100/&format=png')
        .set('Cookie', cookie);
      expect(pngRes.status).toBe(200);
      expect(pngRes.headers['content-type']).toContain('image/png');
      expect(Buffer.from(pngRes.body).subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

      const svgRes = await client
        .get('/api/admin/qr?url=https://inventario.local/&format=svg')
        .set('Cookie', cookie);
      expect(svgRes.status).toBe(200);
      expect(svgRes.headers['content-type']).toContain('image/svg+xml');
      const svgText = svgRes.text ?? Buffer.from(svgRes.body).toString('utf8');
      expect(svgText).toContain('<svg');
    } finally {
      close();
    }
  });

  it('exporta Excel con columnas originales, N° FOTOS y ESTADO FOTOS preservando ceros iniciales y multilínea', async () => {
    const { app, close } = createApp({ storageDir: tmpDir });
    try {
      const { client, cookie } = await setupAndLogin(app);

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

      // Subir 2 fotos al ítem 1 (Parcial) y 4 fotos al ítem 188 (Completo)
      const list1 = await client.get('/api/admin/items?q=803700121561').set('Cookie', cookie).expect(200);
      const list188 = await client.get('/api/admin/items?q=050000021750').set('Cookie', cookie).expect(200);
      const png = await makePngBuffer();

      await client
        .post(`/api/admin/items/${list1.body.items[0].id}/images`)
        .set('Cookie', cookie)
        .attach('images', png, 'a.png')
        .attach('images', png, 'b.png')
        .expect(201);

      await client
        .post(`/api/admin/items/${list188.body.items[0].id}/images`)
        .set('Cookie', cookie)
        .attach('images', png, '1.png')
        .attach('images', png, '2.png')
        .attach('images', png, '3.png')
        .attach('images', png, '4.png')
        .expect(201);

      const exportRes = await client
        .get('/api/admin/export')
        .set('Cookie', cookie)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });

      expect(exportRes.status).toBe(200);
      expect(exportRes.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(exportRes.body as unknown as ArrayBuffer);
      const ws = wb.worksheets[0]!;

      const headers = ws.getRow(1).values as Array<string | undefined>;
      expect(headers.slice(1)).toEqual([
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
        'N° FOTOS',
        'ESTADO FOTOS',
      ]);

      expect(ws.rowCount).toBe(441); // 1 header + 440 items
      // Fila 2 -> ítem 1 (2 fotos, Parcial)
      expect(ws.getRow(2).getCell(16).value).toBe(2);
      expect(ws.getRow(2).getCell(17).value).toBe('Parcial');
      // Fila 189 -> ítem 188 (código con cero inicial, 4 fotos, Completo)
      expect(ws.getRow(189).getCell(2).value).toBe('050000021750');
      expect(ws.getRow(189).getCell(16).value).toBe(4);
      expect(ws.getRow(189).getCell(17).value).toBe('Completo');
      // Fila 441 -> ítem 440 (0 fotos, Pendiente, observación multilínea)
      expect(ws.getRow(441).getCell(15).value).toBe(
        'Procesador Corei5-8250\nMemoria 4Gb de RAM\nDisco Duro 256Gb'
      );
      expect(ws.getRow(441).getCell(16).value).toBe(0);
      expect(ws.getRow(441).getCell(17).value).toBe('Pendiente');
    } finally {
      close();
    }
  });
});
