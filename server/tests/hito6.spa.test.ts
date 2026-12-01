import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestClient } from './helpers/httpClient.js';

describe('Hito 6: Servicio Estático de client/dist, Fallback SPA y Script Start', () => {
  let tmpDir: string;
  let clientDistDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-h6-'));
    clientDistDir = path.join(tmpDir, 'client-dist');
    fs.mkdirSync(path.join(clientDistDir, 'assets'), { recursive: true });
    fs.writeFileSync(
      path.join(clientDistDir, 'index.html'),
      '<!doctype html><html><body><div id="root">SPA_OK</div></body></html>',
      'utf8'
    );
    fs.writeFileSync(
      path.join(clientDistDir, 'assets', 'bundle.js'),
      'console.log("ok");',
      'utf8'
    );
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('sirve estáticos de clientDistDir y aplica fallback SPA excluyendo /api/*', async () => {
    const { app, close } = createApp({ storageDir: tmpDir, clientDistDir });
    const client = createTestClient(app);
    try {
      const rootRes = await client.get('/');
      expect(rootRes.status).toBe(200);
      expect(rootRes.text).toContain('SPA_OK');
      expect(rootRes.headers['cache-control']).toContain('no-cache');

      const assetRes = await client.get('/assets/bundle.js');
      expect(assetRes.status).toBe(200);
      expect(assetRes.text).toContain('console.log("ok")');

      const spaRoute = await client.get('/admin/items/12345');
      expect(spaRoute.status).toBe(200);
      expect(spaRoute.text).toContain('SPA_OK');

      const spaQr = await client.get('/admin/qr');
      expect(spaQr.status).toBe(200);
      expect(spaQr.text).toContain('SPA_OK');

      const unknownApi = await client.get('/api/ruta-inexistente');
      expect(unknownApi.status).toBe(404);
      expect(unknownApi.body.error).toBe('NO_ENCONTRADO');

      const postNonApi = await client.post('/admin/items/12345').send({});
      expect(postNonApi.status).toBe(404);
    } finally {
      close();
    }
  });

  it('configura script start/build/test en server/package.json', () => {
    const pkgPath = path.resolve(import.meta.dirname, '..', 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.start).toBe('node dist/index.js');
    expect(pkg.scripts.build).toBe('tsc');
    expect(pkg.scripts.test).toBe('vitest run');
  });
});
