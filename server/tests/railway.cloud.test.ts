import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestClient } from './helpers/httpClient.js';

describe('Configuración Cloud / Railway', () => {
  let tmpDir: string;
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'ALLOW_REMOTE_SETUP',
    'TRUST_PROXY',
    'COOKIE_SECURE',
    'RAILWAY_PUBLIC_DOMAIN',
    'PUBLIC_URL',
    'RAILWAY_ENVIRONMENT',
  ];

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-cloud-'));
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

  it('permite setup remoto una sola vez con ALLOW_REMOTE_SETUP=true y sugiere dominio HTTPS en Railway', async () => {
    process.env.ALLOW_REMOTE_SETUP = 'true';
    process.env.TRUST_PROXY = '1';
    process.env.COOKIE_SECURE = 'true';
    process.env.RAILWAY_PUBLIC_DOMAIN = 'inventario-bandera.up.railway.app';

    const { app, close } = createApp({ storageDir: tmpDir });
    const client = createTestClient(app, '203.0.113.10');
    try {
      const setupRes = await client
        .post('/api/setup')
        .send({ adminPassword: 'AdminCloud2026!', pin: '1234' });
      expect(setupRes.status).toBe(204);

      const secondSetup = await client
        .post('/api/setup')
        .send({ adminPassword: 'OtherPassword2026!', pin: '9999' });
      expect(secondSetup.status).toBe(403);

      const loginRes = await client
        .post('/api/admin/login')
        .send({ password: 'AdminCloud2026!' });
      expect(loginRes.status).toBe(204);
      const setCookie = loginRes.headers['set-cookie']?.[0] ?? '';
      expect(setCookie).toContain('Secure');

      const cookiePair = setCookie.split(';')[0];
      const netRes = await client.get('/api/admin/network').set('Cookie', cookiePair);
      expect(netRes.status).toBe(200);
      expect(netRes.body.suggestedUrl).toBe('https://inventario-bandera.up.railway.app/');
      expect(netRes.body.addresses).toEqual([]);
    } finally {
      close();
    }
  });
});
