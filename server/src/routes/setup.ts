import { Router } from 'express';
import { hashSecret } from '../auth/crypto.js';
import type { AppDatabase } from '../db/database.js';
import { defaultGetClientIp, isLoopbackAddress } from '../utils/network.js';

const PIN_REGEX = /^\d{1,4}$/;
const MIN_PASSWORD_LEN = 8;
const MAX_SECRET_LEN = 128;

export function createSetupRouter(db: AppDatabase): Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.json({ needsSetup: db.needsSetup() });
  });

  router.post('/', async (req, res, next) => {
    try {
      const clientIp = defaultGetClientIp(req);
      const allowRemoteSetup = process.env.ALLOW_REMOTE_SETUP === 'true';
      if ((!allowRemoteSetup && !isLoopbackAddress(clientIp)) || !db.needsSetup()) {
        res.status(403).json({
          error: 'SETUP_NO_PERMITIDO',
          message: 'La configuración inicial solo está permitida antes del primer uso (y en red local desde localhost)',
        });
        return;
      }

      const { adminPassword, pin } = (req.body ?? {}) as {
        adminPassword?: unknown;
        pin?: unknown;
      };

      if (
        typeof adminPassword !== 'string' ||
        adminPassword.length < MIN_PASSWORD_LEN ||
        adminPassword.length > MAX_SECRET_LEN ||
        adminPassword.trim().length === 0 ||
        typeof pin !== 'string' ||
        !PIN_REGEX.test(pin)
      ) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'Contraseña (mín. 8 caracteres) y PIN numérico (1-4 dígitos) son obligatorios',
        });
        return;
      }

      const [adminHash, pinHash] = await Promise.all([
        hashSecret(adminPassword),
        hashSecret(pin),
      ]);

      const saved = db.saveInitialCredentials(adminHash, pinHash);
      if (!saved) {
        res.status(403).json({
          error: 'SETUP_NO_PERMITIDO',
          message: 'El sistema ya fue configurado',
        });
        return;
      }

      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
