import { Router } from 'express';
import { verifySecret } from '../auth/crypto.js';
import {
  ADMIN_COOKIE,
  ADMIN_SESSION_TTL_MS,
  createRateLimiter,
  createRequireSession,
  getSessionCookieOptions,
} from '../auth/middleware.js';
import type { DataStore } from '../db/types.js';
import { ImportPreviewStore } from '../services/excelImporter.js';
import type { ImageStorage } from '../services/imageStore.js';
import { defaultGetClientIp } from '../utils/network.js';
import { createAdminImportRouter } from './adminImport.js';
import { createAdminItemsRouter } from './adminItems.js';
import { createAdminToolsRouter } from './adminTools.js';

const MAX_PASSWORD_LEN = 128;

export function createAdminRouter(
  db: DataStore,
  imageStore: ImageStorage,
  serverPort: number
): Router {
  const router = Router();
  const previewStore = new ImportPreviewStore();

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    getClientIp: defaultGetClientIp,
  });

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const { password } = (req.body ?? {}) as { password?: unknown };
      if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LEN) {
        res.status(401).json({
          error: 'CREDENCIALES_INVALIDAS',
          message: 'Contraseña incorrecta',
        });
        return;
      }

      const storedHash = await db.getSetting('admin_password_hash');
      if (!storedHash || !(await verifySecret(password, storedHash))) {
        res.status(401).json({
          error: 'CREDENCIALES_INVALIDAS',
          message: 'Contraseña incorrecta',
        });
        return;
      }

      const token = await db.createSession('admin', ADMIN_SESSION_TTL_MS);
      res.cookie(ADMIN_COOKIE, token, {
        ...getSessionCookieOptions(),
        maxAge: ADMIN_SESSION_TTL_MS,
      });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  const requireAdmin = createRequireSession(db, ADMIN_COOKIE, ['admin']);
  router.use(requireAdmin);

  router.post('/logout', async (req, res, next) => {
    try {
      const token =
        typeof req.cookies?.[ADMIN_COOKIE] === 'string' ? req.cookies[ADMIN_COOKIE] : undefined;
      await db.deleteSession(token);
      res.clearCookie(ADMIN_COOKIE, getSessionCookieOptions());
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', (_req, res) => {
    res.json({ ok: true });
  });

  router.use('/import', createAdminImportRouter(db, previewStore));
  router.use('/items', createAdminItemsRouter(db, imageStore));
  router.use('/', createAdminToolsRouter(db, serverPort));

  return router;
}
