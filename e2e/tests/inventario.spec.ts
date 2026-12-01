import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { ensureFixtureImages } from '../fixtures/generate-pngs.ts';
import {
  EXCEL_PATH,
  loginAsAdmin,
  uploadImages,
  waitForImagesLoaded,
} from '../fixtures/helpers.ts';

const ADMIN_PASSWORD = 'AdminSeguro2025!';
const INITIAL_PIN = '1234';
const UPDATED_PIN = '4321';

test.describe.serial('Inventario Patrimonial QR - Suite E2E completa', () => {
  let fixturePaths: string[] = [];

  test.beforeAll(() => {
    expect(fs.existsSync(EXCEL_PATH)).toBe(true);
    fixturePaths = ensureFixtureImages();
    expect(fixturePaths).toHaveLength(5);
  });

  test('1. Setup inicial en loopback', async ({ page }) => {
    await page.goto('/admin/setup');
    await expect(page.getByTestId('setup-password')).toBeVisible();
    await expect(page.getByTestId('setup-pin')).toBeVisible();

    await page.getByTestId('setup-password').fill(ADMIN_PASSWORD);
    await page.getByTestId('setup-pin').fill(INITIAL_PIN);

    const [setupResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/setup') && res.request().method() === 'POST',
      ),
      page.getByTestId('setup-submit').click(),
    ]);
    expect(setupResponse.status()).toBe(204);

    await page.waitForURL(/\/admin(\/login)?/);
  });

  test('2. Redirección de /admin sin sesión y login de administrador', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto('/admin');
      await page.waitForURL(/\/admin\/login/);
      await expect(page.getByTestId('admin-password')).toBeVisible();

      await loginAsAdmin(page, ADMIN_PASSWORD);
      await expect(page.getByTestId('items-search')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('3. Importación Excel (440 ítems), filtro "LAPTOP XO", subida 4/4 imágenes, PIN, QR y exportación Excel', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    try {
      await page.goto('/admin/login');
      await loginAsAdmin(page, ADMIN_PASSWORD);

      // Importar Excel real
      await page.goto('/admin/importar');
      await expect(page.getByTestId('import-file')).toBeAttached();

      const previewEl = page.getByTestId('import-preview');
      await page.getByTestId('import-file').setInputFiles(EXCEL_PATH);

      await expect(previewEl).toBeVisible({ timeout: 20_000 });
      const previewTag = await previewEl.evaluate((el) => el.tagName.toLowerCase());
      if (previewTag === 'button') {
        await Promise.all([
          page.waitForResponse(
            (res) =>
              res.url().includes('/api/admin/import/preview') && res.request().method() === 'POST',
          ),
          previewEl.click(),
        ]);
      }

      await expect(page.getByTestId('import-commit')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('body')).toContainText('440');

      const [commitResponse] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes('/api/admin/import/commit') && res.request().method() === 'POST',
        ),
        page.getByTestId('import-commit').click(),
      ]);
      expect(commitResponse.status()).toBe(200);

      await expect(page.getByTestId('import-result')).toBeVisible();
      await expect(page.getByTestId('import-result')).toContainText('440');

      // Ir a /admin y filtrar "LAPTOP XO"
      await page.goto('/admin');
      const searchInput = page.getByTestId('items-search');
      await expect(searchInput).toBeVisible();
      await searchInput.fill('LAPTOP XO');

      const laptopRow = page.locator('[data-testid="item-row"][data-orden="188"]');
      await expect(laptopRow).toBeVisible({ timeout: 10_000 });
      await expect(laptopRow).toContainText('050000021750');

      // Abrir ítem 188
      await laptopRow.click();
      const imageCount = page.getByTestId('image-count');
      await expect(imageCount).toBeVisible();
      await expect(imageCount).toHaveText(/0\s*\/\s*4/);

      // Subir 3 imágenes y verificar contador 3/4
      const uploadInput = page.getByTestId('image-upload-input');
      await uploadImages(uploadInput, fixturePaths.slice(0, 3));
      await expect(imageCount).toHaveText(/3\s*\/\s*4/, { timeout: 15_000 });
      await waitForImagesLoaded(page, '[data-testid="image-thumb"]', 3);

      // Intentar superar el límite (3 + 2 = 5) y verificar rechazo (image-limit-msg)
      if ((await uploadInput.getAttribute('multiple')) !== null) {
        await uploadInput.setInputFiles(fixturePaths.slice(3, 5));
        await expect(page.getByTestId('image-limit-msg')).toBeVisible();
        await expect(imageCount).toHaveText(/3\s*\/\s*4/);
      }

      // Completar la 4ta imagen, verificar 4/4 y bloqueo de la 5ta
      await uploadImages(uploadInput, [fixturePaths[3]]);
      await expect(imageCount).toHaveText(/4\s*\/\s*4/, { timeout: 15_000 });
      await waitForImagesLoaded(page, '[data-testid="image-thumb"]', 4);

      if ((await uploadInput.count()) > 0 && (await uploadInput.isEnabled())) {
        await uploadInput.setInputFiles(fixturePaths[4]);
      }
      await expect(page.getByTestId('image-limit-msg')).toBeVisible();
      await expect(imageCount).toHaveText(/4\s*\/\s*4/);
      await expect(page.getByTestId('image-thumb')).toHaveCount(4);

      // Verificar vista QR
      await page.goto('/admin/qr');
      await expect(page.getByTestId('qr-image')).toBeVisible();
      await expect(page.getByTestId('qr-download-png')).toBeVisible();
      await expect(page.getByTestId('qr-download-svg')).toBeVisible();

      // Fijar nuevo PIN en ajustes
      await page.goto('/admin/ajustes');
      await expect(page.getByTestId('settings-pin')).toBeVisible();
      await page.getByTestId('settings-pin').fill(UPDATED_PIN);

      const [pinResponse] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes('/api/admin/settings/pin') && res.request().method() === 'PUT',
        ),
        page.getByTestId('settings-pin-save').click(),
      ]);
      expect(pinResponse.status()).toBe(204);

      // Descargar y verificar exportación Excel
      const exportButton = page.getByTestId('export-excel');
      await expect(exportButton).toBeVisible();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        exportButton.click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/\.xlsx$/i);
      const downloadedFile = await download.path();
      expect(downloadedFile).toBeTruthy();
      const fileBuffer = fs.readFileSync(downloadedFile!);
      expect(fileBuffer.length).toBeGreaterThan(1000);
      // XLSX is a ZIP container starting with PK
      expect(fileBuffer[0]).toBe(0x50);
      expect(fileBuffer[1]).toBe(0x4b);
    } finally {
      await context.close();
    }
  });

  test('4. Búsqueda pública móvil (390x844) por orden y por código patrimonial', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();

    try {
      await page.goto('/');
      await expect(page.getByTestId('lookup-item')).toBeVisible();
      await expect(page.getByTestId('lookup-pin')).toBeVisible();

      // Búsqueda por N° de orden (1)
      await page.getByTestId('lookup-item').fill('1');
      await page.getByTestId('lookup-pin').fill(UPDATED_PIN);
      await page.getByTestId('lookup-submit').click();

      await expect(page.getByTestId('item-detail')).toBeVisible();
      await expect(
        page.locator('[data-testid="item-field"][data-label="DENOMINACIÓN"]'),
      ).toContainText('MONITOR');
      await expect(
        page.locator('[data-testid="item-field"][data-label="CÓDIGO PATRIMONIAL"]'),
      ).toContainText('803700121561');
      await expect(
        page.locator('[data-testid="item-field"][data-label="MARCA"]'),
      ).toContainText('LG');

      // Verificar privacidad: nunca exponer DNI
      await expect(page.locator('body')).not.toContainText('21428947');

      // Nueva búsqueda por código patrimonial (050000021750 - ítem 188 con 4 fotos)
      await page.getByTestId('new-search').click();
      await expect(page.getByTestId('lookup-item')).toBeVisible();

      await page.getByTestId('lookup-item').fill('050000021750');
      const pinField = page.getByTestId('lookup-pin');
      if (await pinField.isVisible()) {
        await pinField.fill(UPDATED_PIN);
      }
      await page.getByTestId('lookup-submit').click();

      await expect(page.getByTestId('item-detail')).toBeVisible();
      await expect(
        page.locator('[data-testid="item-field"][data-label="DENOMINACIÓN"]'),
      ).toContainText('LAPTOP XO 1.5');
      await expect(
        page.locator('[data-testid="item-field"][data-label="CÓDIGO PATRIMONIAL"]'),
      ).toContainText('050000021750');

      await waitForImagesLoaded(page, '[data-testid="item-image"]', 4);
    } finally {
      await context.close();
    }
  });

  test('5. Bloqueo temporal (429) tras 5 PIN incorrectos en búsqueda pública', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();

    try {
      await page.goto('/');
      let blockedStatusObserved = false;

      for (let attempt = 1; attempt <= 6; attempt += 1) {
        await page.getByTestId('lookup-item').fill('1');
        await page.getByTestId('lookup-pin').fill(String(9000 + attempt));

        const [res] = await Promise.all([
          page.waitForResponse(
            (response) =>
              response.url().includes('/api/public/lookup') &&
              response.request().method() === 'POST',
          ),
          page.getByTestId('lookup-submit').click(),
        ]);

        await expect(page.getByTestId('lookup-error')).toBeVisible();
        if (res.status() === 429) {
          blockedStatusObserved = true;
          break;
        }
        expect(res.status()).toBe(401);
      }

      expect(blockedStatusObserved).toBe(true);

      // Confirmar que incluso un PIN válido queda bloqueado mientras dure el rate limit
      await page.getByTestId('lookup-item').fill('1');
      await page.getByTestId('lookup-pin').fill(UPDATED_PIN);
      const [blockedRetry] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.url().includes('/api/public/lookup') &&
            response.request().method() === 'POST',
        ),
        page.getByTestId('lookup-submit').click(),
      ]);
      expect(blockedRetry.status()).toBe(429);
      await expect(page.getByTestId('lookup-error')).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
