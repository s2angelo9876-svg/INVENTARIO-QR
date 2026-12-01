import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateSessionToken, hashSessionToken } from '../auth/crypto.js';
import type {
  ImportCommitResponse,
  LabeledValue,
  ParsedImport,
  PublicMeta,
} from '../types.js';
import { stripAccentsAndLower } from '../utils/text.js';

export type SessionType = 'admin' | 'public';

interface ExistingItemRow {
  id: string;
  orden: number;
  codigo_patrimonial: string | null;
  denominacion: string;
  fields_json: string;
}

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

      CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY,
        orden INTEGER NOT NULL,
        codigo_patrimonial TEXT,
        denominacion TEXT NOT NULL,
        marca TEXT NOT NULL DEFAULT '',
        modelo TEXT NOT NULL DEFAULT '',
        tipo TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '',
        serie TEXT NOT NULL DEFAULT '',
        ancho TEXT NOT NULL DEFAULT '',
        largo TEXT NOT NULL DEFAULT '',
        alto TEXT NOT NULL DEFAULT '',
        otros TEXT NOT NULL DEFAULT '',
        situacion TEXT NOT NULL DEFAULT '',
        estado TEXT NOT NULL DEFAULT '',
        observacion TEXT NOT NULL DEFAULT '',
        fields_json TEXT NOT NULL,
        search_text TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_items_orden ON items(orden);
      CREATE INDEX IF NOT EXISTS idx_items_codigo ON items(codigo_patrimonial);

      CREATE TABLE IF NOT EXISTS item_images (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_item_images_item ON item_images(item_id, sort_order);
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

  public getPublicMeta(): PublicMeta | null {
    const raw = this.getSetting('public_meta');
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PublicMeta;
    } catch {
      return null;
    }
  }

  public getGeneralMeta(): LabeledValue[] {
    const raw = this.getSetting('general_meta');
    if (!raw) return [];
    try {
      return JSON.parse(raw) as LabeledValue[];
    } catch {
      return [];
    }
  }

  public commitImport(parsed: ParsedImport, now = Date.now()): ImportCommitResponse {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const existingRows = this.sqlite
        .prepare('SELECT id, orden, codigo_patrimonial, denominacion, fields_json FROM items')
        .all() as unknown as ExistingItemRow[];

      const byCode = new Map<string, ExistingItemRow>();
      const byOrdenDenom = new Map<string, ExistingItemRow>();

      for (const row of existingRows) {
        if (row.codigo_patrimonial) {
          byCode.set(row.codigo_patrimonial, row);
        }
        const key = `${row.orden}::${stripAccentsAndLower(row.denominacion)}`;
        if (!byOrdenDenom.has(key)) {
          byOrdenDenom.set(key, row);
        }
      }

      const matchedIds = new Set<string>();
      const insertStmt = this.sqlite.prepare(`
        INSERT INTO items (
          id, orden, codigo_patrimonial, denominacion, marca, modelo, tipo, color, serie,
          ancho, largo, alto, otros, situacion, estado, observacion,
          fields_json, search_text, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const updateStmt = this.sqlite.prepare(`
        UPDATE items SET
          orden = ?, codigo_patrimonial = ?, denominacion = ?, marca = ?, modelo = ?,
          tipo = ?, color = ?, serie = ?, ancho = ?, largo = ?, alto = ?, otros = ?,
          situacion = ?, estado = ?, observacion = ?, fields_json = ?, search_text = ?,
          updated_at = ?
        WHERE id = ?
      `);

      let created = 0;
      let updated = 0;
      let unchanged = 0;

      for (const item of parsed.items) {
        const fieldsJson = JSON.stringify(item.fields);
        let existing: ExistingItemRow | undefined;

        if (item.codigoPatrimonial) {
          existing = byCode.get(item.codigoPatrimonial);
        } else {
          existing = byOrdenDenom.get(`${item.orden}::${stripAccentsAndLower(item.denominacion)}`);
        }

        if (existing && !matchedIds.has(existing.id)) {
          matchedIds.add(existing.id);
          const sameContent =
            existing.orden === item.orden &&
            existing.codigo_patrimonial === item.codigoPatrimonial &&
            existing.denominacion === item.denominacion &&
            existing.fields_json === fieldsJson;

          if (sameContent) {
            unchanged += 1;
          } else {
            updateStmt.run(
              item.orden,
              item.codigoPatrimonial,
              item.denominacion,
              item.marca,
              item.modelo,
              item.tipo,
              item.color,
              item.serie,
              item.ancho,
              item.largo,
              item.alto,
              item.otros,
              item.situacion,
              item.estado,
              item.observacion,
              fieldsJson,
              item.searchText,
              now,
              existing.id
            );
            updated += 1;
          }
        } else {
          insertStmt.run(
            crypto.randomUUID(),
            item.orden,
            item.codigoPatrimonial,
            item.denominacion,
            item.marca,
            item.modelo,
            item.tipo,
            item.color,
            item.serie,
            item.ancho,
            item.largo,
            item.alto,
            item.otros,
            item.situacion,
            item.estado,
            item.observacion,
            fieldsJson,
            item.searchText,
            now,
            now
          );
          created += 1;
        }
      }

      this.setSetting('public_meta', JSON.stringify(parsed.meta));
      this.setSetting('general_meta', JSON.stringify(parsed.general));
      this.setSetting('excel_columns', JSON.stringify(parsed.columns.map((c) => c.label)));

      const countRow = this.sqlite
        .prepare('SELECT COUNT(*) AS cnt FROM items')
        .get() as { cnt: number };

      this.sqlite.exec('COMMIT');

      return {
        created,
        updated,
        unchanged,
        totalItems: countRow.cnt,
        warnings: parsed.warnings,
      };
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  public close(): void {
    this.sqlite.close();
  }
}
