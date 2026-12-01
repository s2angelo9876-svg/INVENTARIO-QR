import fs from 'node:fs';

export default async function globalTeardown(): Promise<void> {
  const storageDir = process.env.E2E_STORAGE_DIR;
  if (!storageDir) return;
  try {
    fs.rmSync(storageDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on Windows if file locks release asynchronously
  }
}
