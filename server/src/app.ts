import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { AppDatabase } from './db/database.js';
import { PostgresDatabase } from './db/postgresDatabase.js';
import type { DataStore } from './db/types.js';
import { createAdminRouter } from './routes/adminAuth.js';
import { createImagesRouter } from './routes/images.js';
import { createPublicRouter } from './routes/public.js';
import { createSetupRouter } from './routes/setup.js';
import type { ImageStorage } from './services/imageStore.js';
import { createImageStorage } from './services/r2ImageStore.js';

export interface AppOptions {
  storageDir: string;
  clientDistDir?: string;
  port?: number;
  databaseUrl?: string;
  db?: DataStore;
  imageStore?: ImageStorage;
}

export interface AppContext {
  app: Express;
  db: DataStore;
  imageStore: ImageStorage;
  close: () => Promise<void> | void;
}

export function createApp(options: AppOptions): AppContext {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL?.trim();
  const db: DataStore =
    options.db ??
    (databaseUrl
      ? new PostgresDatabase(databaseUrl, options.storageDir)
      : new AppDatabase(options.storageDir));
  const imageStore: ImageStorage =
    options.imageStore ?? createImageStorage(options.storageDir);
  const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);
  const serverPort = options.port ?? (Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000);
  const app = express();

  const trustProxy =
    process.env.TRUST_PROXY === '1' ||
    process.env.TRUST_PROXY === 'true' ||
    Boolean(process.env.RAILWAY_ENVIRONMENT) ||
    Boolean(process.env.RENDER);
  if (trustProxy) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/setup', createSetupRouter(db));
  app.use('/api/public', createPublicRouter(db));
  app.use('/api/images', createImagesRouter(db, imageStore));
  app.use('/api/admin', createAdminRouter(db, imageStore, serverPort));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'NO_ENCONTRADO', message: 'Ruta de API no encontrada' });
  });

  if (options.clientDistDir) {
    const distDir = path.resolve(options.clientDistDir);
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(
        express.static(distDir, {
          index: 'index.html',
          maxAge: '1h',
          setHeaders: (res, filePath) => {
            if (path.basename(filePath) === 'index.html') {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const errorCode = err.code === 'LIMIT_FILE_SIZE' ? 'ARCHIVO_MUY_GRANDE' : 'VALIDACION';
      if (!res.headersSent) {
        res.status(status).json({ error: errorCode, message: err.message });
      }
      return;
    }
    const errStatus =
      err && typeof err === 'object' && 'status' in err
        ? (err as { status?: unknown }).status
        : undefined;
    if (errStatus === 413) {
      if (!res.headersSent) {
        res.status(413).json({ error: 'ARCHIVO_MUY_GRANDE', message: 'Carga excede el tamaño máximo' });
      }
      return;
    }
    if (err instanceof SyntaxError && errStatus === 400) {
      if (!res.headersSent) {
        res.status(400).json({ error: 'VALIDACION', message: 'Cuerpo JSON inválido' });
      }
      return;
    }
    console.error('[server error]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'ERROR_INTERNO', message: 'Error interno del servidor' });
    }
  });

  return {
    app,
    db,
    imageStore,
    close: () => db.close(),
  };
}
