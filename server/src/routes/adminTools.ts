import { Router } from 'express';
import QRCode from 'qrcode';
import { hashSecret, verifySecret } from '../auth/crypto.js';
import type { DataStore } from '../db/types.js';
import { buildInventoryExportBuffer } from '../services/excelExporter.js';
import { extractLanAddresses } from '../utils/network.js';

const PIN_REGEX = /^\d{1,4}$/;
const MIN_PASSWORD_LEN = 8;
const MAX_SECRET_LEN = 128;

export function createAdminToolsRouter(db: DataStore, serverPort: number): Router {
  const router = Router();

  router.put('/settings/pin', async (req, res, next) => {
    try {
      const { pin } = (req.body ?? {}) as { pin?: unknown };
      if (typeof pin !== 'string' || !PIN_REGEX.test(pin)) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'El PIN debe tener entre 1 y 4 dígitos numéricos',
        });
        return;
      }

      const pinHash = await hashSecret(pin);
      await db.setSetting('pin_hash', pinHash);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.put('/settings/password', async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = (req.body ?? {}) as {
        currentPassword?: unknown;
        newPassword?: unknown;
      };

      if (
        typeof currentPassword !== 'string' ||
        currentPassword.length === 0 ||
        currentPassword.length > MAX_SECRET_LEN ||
        typeof newPassword !== 'string' ||
        newPassword.length < MIN_PASSWORD_LEN ||
        newPassword.length > MAX_SECRET_LEN ||
        newPassword.trim().length === 0
      ) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'Contraseña actual y nueva contraseña (mín. 8 caracteres) son obligatorias',
        });
        return;
      }

      const storedHash = await db.getSetting('admin_password_hash');
      if (!storedHash || !(await verifySecret(currentPassword, storedHash))) {
        res.status(401).json({
          error: 'CREDENCIALES_INVALIDAS',
          message: 'La contraseña actual es incorrecta',
        });
        return;
      }

      const newHash = await hashSecret(newPassword);
      await db.setSetting('admin_password_hash', newHash);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get('/network', (_req, res) => {
    const publicUrlEnv = process.env.PUBLIC_URL?.trim();
    const renderExternalUrl = process.env.RENDER_EXTERNAL_URL?.trim();
    const railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN?.trim();
    if (publicUrlEnv) {
      const normalized = publicUrlEnv.endsWith('/') ? publicUrlEnv : `${publicUrlEnv}/`;
      res.json({
        addresses: [],
        port: serverPort,
        suggestedUrl: normalized,
      });
      return;
    }
    if (renderExternalUrl) {
      const normalized = renderExternalUrl.endsWith('/')
        ? renderExternalUrl
        : `${renderExternalUrl}/`;
      res.json({
        addresses: [],
        port: serverPort,
        suggestedUrl: normalized,
      });
      return;
    }
    if (railwayDomain) {
      res.json({
        addresses: [],
        port: serverPort,
        suggestedUrl: `https://${railwayDomain}/`,
      });
      return;
    }
    const addresses = extractLanAddresses();
    const suggestedHost = addresses[0]?.address ?? 'localhost';
    res.json({
      addresses,
      port: serverPort,
      suggestedUrl: `http://${suggestedHost}:${serverPort}/`,
    });
  });

  router.get('/qr', async (req, res, next) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      const rawFormat = typeof req.query.format === 'string' ? req.query.format : 'png';

      if (!rawUrl || rawUrl.length > 2048) {
        res.status(400).json({ error: 'VALIDACION', message: 'URL requerida' });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'VALIDACION', message: 'URL inválida' });
        return;
      }

      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'La URL debe usar protocolo http:// o https://',
        });
        return;
      }

      if (rawFormat !== 'png' && rawFormat !== 'svg') {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'Formato inválido (usa png o svg)',
        });
        return;
      }

      const target = parsedUrl.toString();
      if (rawFormat === 'svg') {
        const svg = await QRCode.toString(target, {
          type: 'svg',
          margin: 2,
          errorCorrectionLevel: 'M',
        });
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Content-Security-Policy', "default-src 'none'");
        res.send(svg);
        return;
      }

      const png = await QRCode.toBuffer(target, {
        type: 'png',
        width: 512,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      res.setHeader('Content-Type', 'image/png');
      res.send(png);
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', async (_req, res, next) => {
    try {
      const buffer = await buildInventoryExportBuffer(db);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="inventario-patrimonial-export.xlsx"'
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
