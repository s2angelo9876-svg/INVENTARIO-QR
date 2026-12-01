import cookieParser from 'cookie-parser';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { AppDatabase } from './db/database.js';
import { createAdminRouter } from './routes/adminAuth.js';
import { createSetupRouter } from './routes/setup.js';

export interface AppOptions {
  storageDir: string;
  clientDistDir?: string;
}

export interface AppContext {
  app: Express;
  db: AppDatabase;
  close: () => void;
}

export function createApp(options: AppOptions): AppContext {
  const db = new AppDatabase(options.storageDir);
  const app = express();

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
  app.use('/api/admin', createAdminRouter(db));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'NO_ENCONTRADO', message: 'Ruta de API no encontrada' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      'status' in err &&
      (err as SyntaxError & { status?: number }).status === 400
    ) {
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
    close: () => db.close(),
  };
}
