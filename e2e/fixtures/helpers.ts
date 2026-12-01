import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(__dirname, '../..');
export const EXCEL_PATH = path.join(ROOT_DIR, 'data', 'MI_INVENTARIO_2025-DICIEMBRE.xlsx');

export async function uploadImages(uploadInput: Locator, files: string[]): Promise<void> {
  const isMultiple = (await uploadInput.getAttribute('multiple')) !== null;
  if (isMultiple) {
    await uploadInput.setInputFiles(files);
    return;
  }
  for (const file of files) {
    await uploadInput.setInputFiles(file);
  }
}

export async function waitForImagesLoaded(
  page: Page,
  selector: string,
  expectedCount: number,
): Promise<void> {
  const items = page.locator(selector);
  await expect(items).toHaveCount(expectedCount);
  for (let i = 0; i < expectedCount; i += 1) {
    const item = items.nth(i);
    await item.scrollIntoViewIfNeeded();
    await expect(item).toBeVisible();
    await expect
      .poll(async () =>
        item.evaluate((el) => {
          const imageEl =
            el.tagName === 'IMG' ? (el as HTMLImageElement) : el.querySelector('img');
          return Boolean(imageEl && imageEl.complete && imageEl.naturalWidth > 0);
        }),
      )
      .toBe(true);
  }
}

export async function loginAsAdmin(page: Page, password: string): Promise<void> {
  await page.getByTestId('admin-password').fill(password);
  const [loginResponse] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes('/api/admin/login') && res.request().method() === 'POST',
    ),
    page.getByTestId('admin-login-submit').click(),
  ]);
  expect(loginResponse.status()).toBe(204);
  await page.waitForURL(/\/admin\/?$/);
}
