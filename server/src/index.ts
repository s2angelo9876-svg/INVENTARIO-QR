import { createApp } from './app.js';
import { loadConfig } from './config.js';

async function start(): Promise<void> {
  const config = loadConfig();
  const { app, db, imageStore, close } = createApp({
    storageDir: config.storageDir,
    clientDistDir: config.clientDistDir,
    port: config.port,
    databaseUrl: config.databaseUrl,
  });

  if (db.init) {
    await db.init();
  }

  const server = app.listen(config.port, config.host, () => {
    console.log(
      `Servidor escuchando en http://${config.host}:${config.port} [db=${db.engine}, storage=${imageStore.mode}]`
    );
  });

  let shuttingDown = false;
  function shutdown(): void {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(async () => {
      try {
        await close();
      } finally {
        process.exit(0);
      }
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[startup error]', err);
  process.exit(1);
});
