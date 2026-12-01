import fs from 'node:fs/promises';
import { Router } from 'express';
import { ADMIN_COOKIE, PUBLIC_COOKIE } from '../auth/middleware.js';
import type { AppDatabase } from '../db/database.js';
import { assertSafePathSegment, resolveSafeItemImagePath } from '../services/imageStore.js';

export function createImagesRouter(db: AppDatabase): Router {
  const router = Router();

  router.get('/:imageId', async (req, res, next) => {
    try {
      const adminToken =
        typeof req.cookies?.[ADMIN_COOKIE] === 'string' ? req.cookies[ADMIN_COOKIE] : undefined;
      const pubToken =
        typeof req.cookies?.[PUBLIC_COOKIE] === 'string' ? req.cookies[PUBLIC_COOKIE] : undefined;

      const hasSession =
        db.hasValidSession(adminToken, ['admin']) || db.hasValidSession(pubToken, ['public']);
      if (!hasSession) {
        res.status(401).json({ error: 'NO_AUTORIZADO', message: 'Sesión requerida' });
        return;
      }

      const rawSize = typeof req.query.size === 'string' ? req.query.size : 'full';
      if (rawSize !== 'full' && rawSize !== 'thumb') {
        res.status(400).json({ error: 'VALIDACION', message: 'Parámetro size inválido' });
        return;
      }

      const imageId = req.params.imageId;
      try {
        assertSafePathSegment(imageId);
      } catch {
        res.status(404).json({ error: 'IMAGEN_NO_ENCONTRADA', message: 'Imagen no encontrada' });
        return;
      }

      const owner = db.getImageOwner(imageId);
      if (!owner) {
        res.status(404).json({ error: 'IMAGEN_NO_ENCONTRADA', message: 'Imagen no encontrada' });
        return;
      }

      let filePath: string;
      try {
        filePath = resolveSafeItemImagePath(db.storageDir, owner.itemId, owner.id, rawSize);
      } catch {
        res.status(404).json({ error: 'IMAGEN_NO_ENCONTRADA', message: 'Imagen no encontrada' });
        return;
      }

      let data: Buffer;
      try {
        data = await fs.readFile(filePath);
      } catch {
        res.status(404).json({ error: 'IMAGEN_NO_ENCONTRADA', message: 'Imagen no encontrada' });
        return;
      }

      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
