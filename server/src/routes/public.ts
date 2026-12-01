import { Router } from 'express';
import type { AppDatabase } from '../db/database.js';

export function createPublicRouter(db: AppDatabase): Router {
  const router = Router();

  router.get('/meta', (_req, res) => {
    res.json(db.getPublicMeta());
  });

  return router;
}
