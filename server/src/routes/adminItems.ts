import { Router } from 'express';
import multer from 'multer';
import { ValidationError } from '../db/database.js';
import type { DataStore, PhotoFilter } from '../db/types.js';
import {
  type ImageStorage,
  InvalidImageFormatError,
  MAX_IMAGES_PER_ITEM,
  processImageBatch,
} from '../services/imageStore.js';

const VALID_PHOTO_FILTERS = new Set<PhotoFilter>(['all', 'none', 'partial', 'complete']);

const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 10,
  },
});

export function createAdminItemsRouter(db: DataStore, imageStore: ImageStorage): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rawPhotos = typeof req.query.photos === 'string' ? req.query.photos : 'all';
      if (!VALID_PHOTO_FILTERS.has(rawPhotos as PhotoFilter)) {
        res.status(400).json({ error: 'VALIDACION', message: 'Filtro de fotos inválido' });
        return;
      }

      const parsedPage = Number.parseInt(
        typeof req.query.page === 'string' ? req.query.page : '1',
        10
      );
      const parsedPageSize = Number.parseInt(
        typeof req.query.pageSize === 'string' ? req.query.pageSize : '50',
        10
      );

      const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
      const pageSize =
        Number.isFinite(parsedPageSize) && parsedPageSize >= 1
          ? Math.min(parsedPageSize, 200)
          : 50;

      const result = await db.listItems({
        q,
        photos: rawPhotos as PhotoFilter,
        page,
        pageSize,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const detail = await db.getItemDetail(req.params.id);
      if (!detail) {
        res.status(404).json({ error: 'ITEM_NO_ENCONTRADO', message: 'Ítem no encontrado' });
        return;
      }
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const { fields } = (req.body ?? {}) as { fields?: unknown };
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
        res.status(400).json({ error: 'VALIDACION', message: 'fields debe ser un objeto' });
        return;
      }

      const cleanPatch: Record<string, string> = {};
      for (const [k, v] of Object.entries(fields as Record<string, unknown>)) {
        if (typeof v !== 'string') {
          res.status(400).json({
            error: 'VALIDACION',
            message: `El campo "${k}" debe ser una cadena de texto`,
          });
          return;
        }
        cleanPatch[k] = v;
      }

      const updated = await db.updateItemFields(req.params.id, cleanPatch);
      if (!updated) {
        res.status(404).json({ error: 'ITEM_NO_ENCONTRADO', message: 'Ítem no encontrado' });
        return;
      }
      res.json(updated);
    } catch (err) {
      if (err instanceof ValidationError) {
        res.status(400).json({ error: 'VALIDACION', message: err.message });
        return;
      }
      next(err);
    }
  });

  router.post('/:id/images', uploadImages.array('images', 10), async (req, res, next) => {
    try {
      const itemId = req.params.id;
      if (typeof itemId !== 'string' || !itemId) {
        res.status(400).json({ error: 'VALIDACION', message: 'ID de ítem inválido' });
        return;
      }

      const files = Array.isArray(req.files) ? req.files : [];
      if (files.length === 0) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'Debes adjuntar al menos una imagen',
        });
        return;
      }

      const currentCount = await db.getItemImageCount(itemId);
      if (currentCount === null) {
        res.status(404).json({ error: 'ITEM_NO_ENCONTRADO', message: 'Ítem no encontrado' });
        return;
      }

      if (currentCount + files.length > MAX_IMAGES_PER_ITEM) {
        res.status(409).json({
          error: 'LIMITE_IMAGENES',
          max: MAX_IMAGES_PER_ITEM,
          current: currentCount,
        });
        return;
      }

      const processed = await processImageBatch(files);
      await imageStore.writeBatch(itemId, processed);

      let saved: Awaited<ReturnType<DataStore['addItemImages']>>;
      try {
        saved = await db.addItemImages(
          itemId,
          processed.map((img) => img.id),
          MAX_IMAGES_PER_ITEM
        );
      } catch (dbErr) {
        await Promise.allSettled(processed.map((img) => imageStore.deleteImage(itemId, img.id)));
        throw dbErr;
      }

      if (!saved.ok) {
        await Promise.allSettled(processed.map((img) => imageStore.deleteImage(itemId, img.id)));
        if (saved.reason === 'NOT_FOUND') {
          res.status(404).json({ error: 'ITEM_NO_ENCONTRADO', message: 'Ítem no encontrado' });
          return;
        }
        res.status(409).json({
          error: 'LIMITE_IMAGENES',
          max: MAX_IMAGES_PER_ITEM,
          current: saved.current,
        });
        return;
      }

      res.status(201).json({ images: saved.images });
    } catch (err) {
      if (err instanceof InvalidImageFormatError) {
        res.status(415).json({ error: 'FORMATO_INVALIDO', message: err.message });
        return;
      }
      next(err);
    }
  });

  router.put('/:id/images/order', async (req, res, next) => {
    try {
      const { imageIds } = (req.body ?? {}) as { imageIds?: unknown };
      if (!Array.isArray(imageIds) || imageIds.some((id) => typeof id !== 'string')) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'imageIds debe ser una lista de identificadores',
        });
        return;
      }

      const result = await db.reorderItemImages(req.params.id, imageIds);
      if (!result.ok) {
        if (result.reason === 'NOT_FOUND') {
          res.status(404).json({ error: 'ITEM_NO_ENCONTRADO', message: 'Ítem no encontrado' });
          return;
        }
        res.status(400).json({
          error: 'VALIDACION',
          message: 'La lista de imágenes no coincide con las imágenes del ítem',
        });
        return;
      }

      res.json({ images: result.images });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id/images/:imageId', async (req, res, next) => {
    try {
      const { id: itemId, imageId } = req.params;
      const deleted = await db.deleteItemImage(itemId, imageId);
      if (!deleted) {
        res.status(404).json({ error: 'IMAGEN_NO_ENCONTRADA', message: 'Imagen no encontrada' });
        return;
      }
      await imageStore.deleteImage(itemId, imageId);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
