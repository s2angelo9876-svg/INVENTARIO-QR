import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

if (!process.env.E2E_STORAGE_DIR) {
  process.env.E2E_STORAGE_DIR = fs.mkdtempSync(
    path.join(os.tmpdir(), 'qr-inv-e2e-'),
  );
}

const storageDir = process.env.E2E_STORAGE_DIR;

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  globalTeardown: './global-teardown.ts',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    channel: 'msedge',
    headless: true,
    locale: 'es-PE',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run build && node server/dist/index.js',
    cwd: rootDir,
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      PORT: '3100',
      HOST: '127.0.0.1',
      STORAGE_DIR: storageDir,
      NODE_ENV: 'production',
    },
  },
});
