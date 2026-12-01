import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashSecret, verifySecret } from '../src/auth/crypto.js';
import { isLoopbackAddress } from '../src/utils/network.js';
import { createTestClient } from './helpers/httpClient.js';

describe('Hito 1: Crypto, Loopback, Setup y Auth Admin', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-h1-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('Utilidades de seguridad (scrypt y loopback)', () => {
    it('hashea y verifica secretos con scrypt + salt + timingSafeEqual preservando ceros iniciales', async () => {
      const hash = await hashSecret('0042');
      expect(hash).toContain(':');
      expect(await verifySecret('0042', hash)).toBe(true);
      expect(await verifySecret('42', hash)).toBe(false);
      expect(await verifySecret('0043', hash)).toBe(false);
      expect(await verifySecret('0042', 'invalid-format')).toBe(false);
    });

    it('acepta únicamente direcciones loopback permitidas por el contrato', () => {
      expect(isLoopbackAddress('127.0.0.1')).toBe(true);
      expect(isLoopbackAddress('::1')).toBe(true);
      expect(isLoopbackAddress('::ffff:127.0.0.1')).toBe(true);
      expect(isLoopbackAddress('192.168.1.10')).toBe(false);
      expect(isLoopbackAddress('10.0.0.1')).toBe(false);
      expect(isLoopbackAddress('')).toBe(false);
      expect(isLoopbackAddress(undefined)).toBe(false);
    });
  });

  describe('Health y Setup inicial', () => {
    it('responde ok en GET /api/health', async () => {
      const { app, close } = createApp({ storageDir: tmpDir });
      const client = createTestClient(app);
      try {
        const res = await client.get('/api/health');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true });
      } finally {
        close();
      }
    });

    it('rechaza POST /api/setup con 403 cuando la petición no es loopback ni siquiera con X-Forwarded-For spoof', async () => {
      const { app, close } = createApp({ storageDir: tmpDir });
      const externalClient = createTestClient(app, '192.168.1.50');
      try {
        const statusRes = await externalClient.get('/api/setup/status');
        expect(statusRes.status).toBe(200);
        expect(statusRes.body).toEqual({ needsSetup: true });

        const setupRes = await externalClient
          .post('/api/setup')
          .set('X-Forwarded-For', '127.0.0.1')
          .send({ adminPassword: 'AdminPassword123', pin: '1234' });
        expect(setupRes.status).toBe(403);
      } finally {
        close();
      }
    });

    it('valida contraseña >= 8 y PIN 1-4 dígitos, completa setup y bloquea re-setup con 403', async () => {
      const { app, close } = createApp({ storageDir: tmpDir });
      const client = createTestClient(app, '127.0.0.1');
      try {
        const badPass = await client
          .post('/api/setup')
          .send({ adminPassword: 'short', pin: '1234' });
        expect(badPass.status).toBe(400);

        const badPin = await client
          .post('/api/setup')
          .send({ adminPassword: 'AdminPassword123', pin: 'abc' });
        expect(badPin.status).toBe(400);

        const okRes = await client
          .post('/api/setup')
          .send({ adminPassword: 'AdminPassword123', pin: '0420' });
        expect(okRes.status).toBe(204);

        const statusAfter = await client.get('/api/setup/status');
        expect(statusAfter.status).toBe(200);
        expect(statusAfter.body).toEqual({ needsSetup: false });

        const secondSetup = await client
          .post('/api/setup')
          .send({ adminPassword: 'OtherPassword123', pin: '9999' });
        expect(secondSetup.status).toBe(403);
      } finally {
        close();
      }
    });
  });

  describe('Autenticación Admin y Sesiones', () => {
    it('protege /api/admin/* con 401, emite cookie httpOnly/sameSite=strict y permite logout real', async () => {
      const { app, close } = createApp({ storageDir: tmpDir });
      const client = createTestClient(app, '::ffff:127.0.0.1');
      try {
        expect((await client.get('/api/admin/me')).status).toBe(401);
        expect((await client.post('/api/admin/logout')).status).toBe(401);
        expect((await client.get('/api/admin/items')).status).toBe(401);

        await client
          .post('/api/setup')
          .send({ adminPassword: 'AdminPassword123', pin: '1234' })
          .expect(204);

        const badLogin = await client
          .post('/api/admin/login')
          .send({ password: 'WrongPassword' });
        expect(badLogin.status).toBe(401);

        const loginRes = await client
          .post('/api/admin/login')
          .send({ password: 'AdminPassword123' });
        expect(loginRes.status).toBe(204);

        const setCookieHeader = loginRes.headers['set-cookie'];
        expect(Array.isArray(setCookieHeader)).toBe(true);
        const rawCookie = setCookieHeader![0]!;
        expect(rawCookie).toContain('admin_session=');
        expect(rawCookie).toContain('HttpOnly');
        expect(rawCookie).toContain('SameSite=Strict');
        expect(rawCookie).not.toContain('Secure');

        const cookiePair = rawCookie.split(';')[0]!;
        const meRes = await client
          .get('/api/admin/me')
          .set('Cookie', cookiePair);
        expect(meRes.status).toBe(200);
        expect(meRes.body).toEqual({ ok: true });

        const logoutRes = await client
          .post('/api/admin/logout')
          .set('Cookie', cookiePair);
        expect(logoutRes.status).toBe(204);

        const meAfterLogout = await client
          .get('/api/admin/me')
          .set('Cookie', cookiePair);
        expect(meAfterLogout.status).toBe(401);
      } finally {
        close();
      }
    });

    it('rechaza sesiones expiradas tras 8 horas y JSON malformado con 400', async () => {
      const { app, db, close } = createApp({ storageDir: tmpDir });
      const client = createTestClient(app, '127.0.0.1');
      try {
        const badJson = await client
          .post('/api/setup')
          .set('Content-Type', 'application/json')
          .send('{bad-json');
        expect(badJson.status).toBe(400);

        const expiredToken = db.createSession('admin', -1000);
        const meRes = await client
          .get('/api/admin/me')
          .set('Cookie', `admin_session=${expiredToken}`);
        expect(meRes.status).toBe(401);

        const publicToken = db.createSession('public', 60_000);
        const publicAsAdmin = await client
          .get('/api/admin/me')
          .set('Cookie', `admin_session=${publicToken}`);
        expect(publicAsAdmin.status).toBe(401);
      } finally {
        close();
      }
    });

    it('bloquea con 429 tras 5 intentos fallidos de login admin por IP', async () => {
      const { app, close } = createApp({ storageDir: tmpDir });
      const client = createTestClient(app, '127.0.0.1');
      try {
        await client
          .post('/api/setup')
          .send({ adminPassword: 'AdminPassword123', pin: '1234' })
          .expect(204);

        for (let i = 0; i < 5; i += 1) {
          const res = await client
            .post('/api/admin/login')
            .send({ password: `WrongPass${i}` });
          expect(res.status).toBe(401);
        }

        const blocked = await client
          .post('/api/admin/login')
          .send({ password: 'AdminPassword123' });
        expect(blocked.status).toBe(429);
        expect(blocked.body.error).toBe('DEMASIADOS_INTENTOS');
        expect(typeof blocked.body.retryAfterSeconds).toBe('number');
      } finally {
        close();
      }
    });
  });
});
