import path from 'node:path';

export interface ServerConfig {
  port: number;
  host: string;
  storageDir: string;
  clientDistDir: string;
  databaseUrl?: string;
}

export function loadConfig(): ServerConfig {
  const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
  const host = process.env.HOST?.trim() || '0.0.0.0';
  const defaultStorage = path.resolve(import.meta.dirname, '..', 'storage');
  const storageDir = process.env.STORAGE_DIR?.trim()
    ? path.resolve(process.env.STORAGE_DIR.trim())
    : defaultStorage;
  const clientDistDir = path.resolve(import.meta.dirname, '..', '..', 'client', 'dist');
  const databaseUrl = process.env.DATABASE_URL?.trim() || undefined;

  return { port, host, storageDir, clientDistDir, databaseUrl };
}
