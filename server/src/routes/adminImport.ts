import { Router } from 'express';
import multer from 'multer';
import type { DataStore } from '../db/types.js';
import {
  ImportPreviewStore,
  ImportValidationError,
  parseExcelBuffer,
} from '../services/excelImporter.js';

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
});

export function createAdminImportRouter(
  db: DataStore,
  previewStore: ImportPreviewStore
): Router {
  const router = Router();

  router.post('/preview', uploadExcel.single('file'), async (req, res, next) => {
    try {
      if (!req.file || req.file.buffer.length === 0) {
        res.status(400).json({
          error: 'ARCHIVO_REQUERIDO',
          message: 'Debes adjuntar un archivo Excel (.xlsx)',
        });
        return;
      }

      const sheet =
        typeof req.body?.sheet === 'string'
          ? req.body.sheet
          : typeof req.query.sheet === 'string'
            ? req.query.sheet
            : undefined;
      const keyColumn =
        typeof req.body?.keyColumn === 'string'
          ? req.body.keyColumn
          : typeof req.query.keyColumn === 'string'
            ? req.query.keyColumn
            : undefined;

      const parsed = await parseExcelBuffer(req.file.buffer, { sheet, keyColumn });
      const response = previewStore.save(parsed);
      res.json(response);
    } catch (err) {
      if (err instanceof ImportValidationError) {
        res.status(400).json({ error: 'ARCHIVO_INVALIDO', message: err.message });
        return;
      }
      next(err);
    }
  });

  router.post('/commit', async (req, res, next) => {
    try {
      const { importId } = (req.body ?? {}) as { importId?: unknown };
      if (typeof importId !== 'string' || importId.trim().length === 0) {
        res.status(400).json({
          error: 'VALIDACION',
          message: 'importId es obligatorio',
        });
        return;
      }

      const parsed = previewStore.get(importId);
      if (!parsed) {
        res.status(404).json({
          error: 'VISTA_PREVIA_EXPIRADA',
          message: 'Vista previa no encontrada o expirada',
        });
        return;
      }

      const result = await db.commitImport(parsed);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
