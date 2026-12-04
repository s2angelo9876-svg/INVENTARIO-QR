import { Router } from 'express';
import { verifySecret } from '../auth/crypto.js';
import {
  PUBLIC_COOKIE,
  PUBLIC_SESSION_TTL_MS,
  createRateLimiter,
  getSessionCookieOptions,
} from '../auth/middleware.js';
import type { DataStore } from '../db/types.js';
import { defaultGetClientIp } from '../utils/network.js';

const PIN_REGEX = /^\d{1,4}$/;
const MAX_ITEM_QUERY_LEN = 64;

export function createPublicRouter(db: DataStore): Router {
  const router = Router();

  const generalLookupLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    limit: 60,
    skipSuccessfulRequests: false,
    getClientIp: defaultGetClientIp,
  });

  const pinFailureLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    getClientIp: defaultGetClientIp,
  });

  router.get('/meta', async (_req, res, next) => {
    try {
      res.json(await db.getPublicMeta());
    } catch (err) {
      next(err);
    }
  });

  router.post('/lookup', generalLookupLimiter, pinFailureLimiter, async (req, res, next) => {
    try {
      const { item, pin } = (req.body ?? {}) as { item?: unknown; pin?: unknown };

      if (typeof item !== 'string' || item.trim().length === 0 || item.trim().length > MAX_ITEM_QUERY_LEN) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'Ingresa un N° de orden o código patrimonial',
        });
        return;
      }

      if (pin !== undefined && (typeof pin !== 'string' || !PIN_REGEX.test(pin))) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'El PIN debe tener entre 1 y 4 dígitos',
        });
        return;
      }

      if (pin !== undefined) {
        const storedPinHash = await db.getSetting('pin_hash');
        if (!storedPinHash || !(await verifySecret(pin, storedPinHash))) {
          res.status(401).json({
            error: 'PIN_INCORRECTO',
            message: 'PIN incorrecto',
          });
          return;
        }
        const token = await db.createSession('public', PUBLIC_SESSION_TTL_MS);
        res.cookie(PUBLIC_COOKIE, token, {
          ...getSessionCookieOptions(),
          maxAge: PUBLIC_SESSION_TTL_MS,
        });
      } else {
        const pubToken =
          typeof req.cookies?.[PUBLIC_COOKIE] === 'string'
            ? req.cookies[PUBLIC_COOKIE]
            : undefined;
        if (!(await db.hasValidSession(pubToken, ['public']))) {
          res.status(401).json({
            error: 'PIN_INCORRECTO',
            message: 'Se requiere PIN válido',
          });
          return;
        }
      }

      const found = await db.findPublicItem(item);
      if (!found) {
        res.status(404).json({
          error: 'ITEM_NO_ENCONTRADO',
          message: 'Ítem no encontrado',
        });
        return;
      }

      res.json({ item: found });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const token =
        typeof req.cookies?.[PUBLIC_COOKIE] === 'string' ? req.cookies[PUBLIC_COOKIE] : undefined;
      await db.deleteSession(token);
      res.clearCookie(PUBLIC_COOKIE, getSessionCookieOptions());
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
