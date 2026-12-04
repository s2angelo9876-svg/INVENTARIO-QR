import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { DataStore, SessionType } from '../db/types.js';

export const ADMIN_COOKIE = 'admin_session';
export const PUBLIC_COOKIE = 'pub_session';

export const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const PUBLIC_SESSION_TTL_MS = 30 * 60 * 1000;

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: false,
  path: '/',
};

export function getSessionCookieOptions() {
  const secure =
    process.env.COOKIE_SECURE === 'true' ||
    process.env.COOKIE_SECURE === '1' ||
    Boolean(process.env.RAILWAY_PUBLIC_DOMAIN) ||
    Boolean(process.env.RENDER_EXTERNAL_URL);
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure,
    path: '/',
  };
}

export function createRequireSession(
  db: DataStore,
  cookieName: string,
  expectedTypes: SessionType[]
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token =
        typeof req.cookies?.[cookieName] === 'string' ? req.cookies[cookieName] : undefined;
      if (!(await db.hasValidSession(token, expectedTypes))) {
        res.status(401).json({ error: 'NO_AUTORIZADO', message: 'Sesión inválida o expirada' });
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function createRateLimiter(options: {
  windowMs: number;
  limit: number;
  skipSuccessfulRequests: boolean;
  requestWasSuccessful?: (req: Request, res: Response) => boolean;
  getClientIp: (req: Request) => string;
}): RequestHandler {
  const defaultRetrySeconds = Math.ceil(options.windowMs / 1000);
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    skipSuccessfulRequests: options.skipSuccessfulRequests,
    requestWasSuccessful: options.requestWasSuccessful,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => options.getClientIp(req),
    handler: (req, res) => {
      const rateInfo = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit;
      const retryAfterSeconds = rateInfo?.resetTime
        ? Math.max(1, Math.ceil((rateInfo.resetTime.getTime() - Date.now()) / 1000))
        : defaultRetrySeconds;
      res.status(429).json({
        error: 'DEMASIADOS_INTENTOS',
        retryAfterSeconds,
      });
    },
  });
}
