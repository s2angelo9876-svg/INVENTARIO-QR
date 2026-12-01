import { execSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { ensureFixtureImages } from '../fixtures/generate-pngs.ts';
import {
  EXCEL_PATH,
  ROOT_DIR,
  uploadImages,
  waitForImagesLoaded,
} from '../fixtures/helpers.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultShotsDir = path.resolve(__dirname, '../shots');

const ADMIN_PASSWORD = 'AdminSeguro2025!';
const DEMO_PIN = '1234';

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

async function waitForHealth(baseUrl: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Server not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`El servidor no respondió en ${baseUrl}/api/health tras ${timeoutMs} ms`);
}

async function settlePage(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(150);
}

async function captureScreen(
  page: Page,
  shotsDir: string,
  screenName: string,
): Promise<string[]> {
  const saved: string[] = [];
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await settlePage(page);
    const outPath = path.join(shotsDir, `${screenName}-${vp.name}.png`);
    await page.screenshot({ path: outPath, fullPage: true });
    saved.push(outPath);
    console.log(`Screenshot: ${outPath}`);
  }
  return saved;
}

async function runStep(label: string, fn: () => Promise<void>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[shots] Omitiendo "${label}": ${message}`);
    return false;
  }
}

async function stopChildProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.killed) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 2000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

async function startManagedServer(): Promise<{
  baseUrl: string;
  cleanup: () => Promise<void>;
}> {
  const port = process.env.SHOTS_PORT || '3105';
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-inv-shots-'));

  if (process.env.SHOTS_SKIP_BUILD !== '1') {
    console.log('[shots] Compilando client y server...');
    execSync('npm run build', { cwd: ROOT_DIR, stdio: 'inherit' });
  }

  const serverEntry = path.join(ROOT_DIR, 'server', 'dist', 'index.js');
  const child: ChildProcess = spawn('node', [serverEntry], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: port,
      HOST: '127.0.0.1',
      STORAGE_DIR: storageDir,
      NODE_ENV: 'production',
    },
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  await waitForHealth(baseUrl);

  return {
    baseUrl,
    cleanup: async () => {
      await stopChildProcess(child);
      try {
        fs.rmSync(storageDir, { recursive: true, force: true });
      } catch {
        // Ignore Windows lock cleanup delay
      }
    },
  };
}

async function main(): Promise<void> {
  const shotsDir = path.resolve(process.env.SHOTS_DIR || defaultShotsDir);
  fs.mkdirSync(shotsDir, { recursive: true });
  const fixtures = ensureFixtureImages();

  let baseUrl = process.env.SHOTS_BASE_URL || '';
  let cleanupServer: (() => Promise<void>) | null = null;
  let browser: Browser | null = null;
  let totalSaved = 0;

  try {
    if (!baseUrl) {
      const managed = await startManagedServer();
      baseUrl = managed.baseUrl;
      cleanupServer = managed.cleanup;
    } else {
      await waitForHealth(baseUrl);
    }

    browser = await chromium.launch({ channel: 'msedge', headless: true });

    // 1. Setup
    const setupCtx = await browser.newContext({ baseURL: baseUrl, locale: 'es-PE' });
    const setupPage = await setupCtx.newPage();
    await runStep('setup', async () => {
      await setupPage.goto('/admin/setup');
      await setupPage.getByTestId('setup-password').waitFor({ state: 'visible', timeout: 8000 });
      totalSaved += (await captureScreen(setupPage, shotsDir, 'setup')).length;

      await setupPage.getByTestId('setup-password').fill(ADMIN_PASSWORD);
      await setupPage.getByTestId('setup-pin').fill(DEMO_PIN);
      await Promise.all([
        setupPage.waitForResponse(
          (res) => res.url().includes('/api/setup') && res.request().method() === 'POST',
        ),
        setupPage.getByTestId('setup-submit').click(),
      ]);
    });
    await setupCtx.close();

    // 2. Login
    const adminCtx = await browser.newContext({ baseURL: baseUrl, locale: 'es-PE' });
    const adminPage = await adminCtx.newPage();
    await runStep('login', async () => {
      await adminPage.goto('/admin/login');
      await adminPage.getByTestId('admin-password').waitFor({ state: 'visible', timeout: 8000 });
      totalSaved += (await captureScreen(adminPage, shotsDir, 'login')).length;

      await adminPage.getByTestId('admin-password').fill(ADMIN_PASSWORD);
      await Promise.all([
        adminPage.waitForResponse(
          (res) => res.url().includes('/api/admin/login') && res.request().method() === 'POST',
        ),
        adminPage.getByTestId('admin-login-submit').click(),
      ]);
      await adminPage.waitForURL(/\/admin\/?$/);
    });

    // 3. Importar
    await runStep('importar', async () => {
      await adminPage.goto('/admin/importar');
      await adminPage.getByTestId('import-file').waitFor({ state: 'attached', timeout: 8000 });
      if (fs.existsSync(EXCEL_PATH)) {
        await adminPage.getByTestId('import-file').setInputFiles(EXCEL_PATH);
        const previewEl = adminPage.getByTestId('import-preview');
        await previewEl.waitFor({ state: 'visible', timeout: 15_000 });
        const tag = await previewEl.evaluate((el) => el.tagName.toLowerCase());
        if (tag === 'button') {
          await previewEl.click();
        }
        await adminPage.getByTestId('import-commit').waitFor({ state: 'visible', timeout: 15_000 });
      }
      totalSaved += (await captureScreen(adminPage, shotsDir, 'importar')).length;

      if (await adminPage.getByTestId('import-commit').isVisible()) {
        await Promise.all([
          adminPage.waitForResponse(
            (res) =>
              res.url().includes('/api/admin/import/commit') && res.request().method() === 'POST',
          ),
          adminPage.getByTestId('import-commit').click(),
        ]);
        await adminPage.getByTestId('import-result').waitFor({ state: 'visible', timeout: 15_000 });
      }
    });

    // 4. Admin lista + fotos
    await runStep('admin-lista-fotos', async () => {
      await adminPage.goto('/admin');
      await adminPage.getByTestId('items-search').waitFor({ state: 'visible', timeout: 8000 });
      await adminPage.getByTestId('items-search').fill('LAPTOP XO');
      const row188 = adminPage.locator('[data-testid="item-row"][data-orden="188"]');
      await row188.waitFor({ state: 'visible', timeout: 10_000 });
      await row188.click();

      const uploadInput = adminPage.getByTestId('image-upload-input');
      await uploadInput.waitFor({ state: 'attached', timeout: 8000 });
      await uploadImages(uploadInput, fixtures.slice(0, 3));
      await waitForImagesLoaded(adminPage, '[data-testid="image-thumb"]', 3);

      totalSaved += (await captureScreen(adminPage, shotsDir, 'admin-lista-fotos')).length;
    });

    // 5. QR
    await runStep('qr', async () => {
      await adminPage.goto('/admin/qr');
      await adminPage.getByTestId('qr-image').waitFor({ state: 'visible', timeout: 8000 });
      totalSaved += (await captureScreen(adminPage, shotsDir, 'qr')).length;
    });

    // 6. Ajustes
    await runStep('ajustes', async () => {
      await adminPage.goto('/admin/ajustes');
      await adminPage.getByTestId('settings-pin').waitFor({ state: 'visible', timeout: 8000 });
      totalSaved += (await captureScreen(adminPage, shotsDir, 'ajustes')).length;
    });

    await adminCtx.close();

    // 7 & 8. Pública búsqueda y Ficha ítem
    const publicCtx = await browser.newContext({ baseURL: baseUrl, locale: 'es-PE' });
    const publicPage = await publicCtx.newPage();
    await runStep('publica-busqueda', async () => {
      await publicPage.goto('/');
      await publicPage.getByTestId('lookup-item').waitFor({ state: 'visible', timeout: 8000 });
      totalSaved += (await captureScreen(publicPage, shotsDir, 'publica-busqueda')).length;
    });

    await runStep('ficha-item', async () => {
      await publicPage.getByTestId('lookup-item').fill('050000021750');
      await publicPage.getByTestId('lookup-pin').fill(DEMO_PIN);
      await publicPage.getByTestId('lookup-submit').click();
      await publicPage.getByTestId('item-detail').waitFor({ state: 'visible', timeout: 10_000 });
      await waitForImagesLoaded(publicPage, '[data-testid="item-image"]', 3);
      totalSaved += (await captureScreen(publicPage, shotsDir, 'ficha-item')).length;
    });

    await publicCtx.close();

    if (totalSaved === 0) {
      throw new Error('No se pudo generar ninguna captura.');
    }
    console.log(`[shots] Total capturas generadas: ${totalSaved} en ${shotsDir}`);
  } finally {
    if (browser) {
      await browser.close();
    }
    if (cleanupServer) {
      await cleanupServer();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
