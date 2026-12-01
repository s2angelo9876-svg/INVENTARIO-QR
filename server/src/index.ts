import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const { app, close } = createApp({
  storageDir: config.storageDir,
  clientDistDir: config.clientDistDir,
  port: config.port,
});

const server = app.listen(config.port, config.host, () => {
  console.log(`Servidor escuchando en http://${config.host}:${config.port}`);
});

function shutdown(): void {
  server.close(() => {
    close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
