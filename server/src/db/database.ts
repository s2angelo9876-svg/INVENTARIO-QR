import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateSessionToken, hashSessionToken } from '../auth/crypto.js';

export type SessionType = 'admin' | 'public';

export class AppDatabase {
  public readonly sqlite: DatabaseSync;
  public readonly storageDir: string;

  constructor(storageDir: string) {
    this.storageDir = storageDir;
    fs.mkdirSync(storageDir, { recursive: true });
    const dbPath = path.join(storageDir, 'inventario.db');
    this.sqlite = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.sqlite.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN ('admin', 'public')),
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    `);
  }

  public getSetting(key: string): string | null {
    const row = this.sqlite
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  public setSetting(key: string, value: string): void {
    this.sqlite
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(key, value);
  }

  public needsSetup(): boolean {
    const adminHash = this.getSetting('admin_password_hash');
    const pinHash = this.getSetting('pin_hash');
    return !adminHash || !pinHash;
  }

  public saveInitialCredentials(adminPasswordHash: string, pinHash: string): boolean {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      if (!this.needsSetup()) {
        this.sqlite.exec('ROLLBACK');
        return false;
      }
      this.setSetting('admin_password_hash', adminPasswordHash);
      this.setSetting('pin_hash', pinHash);
      this.sqlite.exec('COMMIT');
      return true;
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  public createSession(type: SessionType, ttlMs: number, now = Date.now()): string {
    this.pruneExpiredSessions(now);
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    this.sqlite
      .prepare(
        'INSERT INTO sessions (token_hash, type, expires_at, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(tokenHash, type, now + ttlMs, now);
    return rawToken;
  }

  public hasValidSession(
    rawToken: string | undefined,
    expectedTypes: SessionType[],
    now = Date.now()
  ): boolean {
    if (!rawToken || expectedTypes.length === 0) return false;
    const tokenHash = hashSessionToken(rawToken);
    const placeholders = expectedTypes.map(() => '?').join(', ');
    const row = this.sqlite
      .prepare(
        `SELECT expires_at FROM sessions
         WHERE token_hash = ? AND type IN (${placeholders})`
      )
      .get(tokenHash, ...expectedTypes) as { expires_at: number } | undefined;

    if (!row) return false;
    if (row.expires_at <= now) {
      this.sqlite.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      return false;
    }
    return true;
  }

  public deleteSession(rawToken: string | undefined): void {
    if (!rawToken) return;
    const tokenHash = hashSessionToken(rawToken);
    this.sqlite.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  public pruneExpiredSessions(now = Date.now()): void {
    this.sqlite.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  }

  public close(): void {
    this.sqlite.close();
  }
}
