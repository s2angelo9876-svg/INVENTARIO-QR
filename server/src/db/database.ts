import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateSessionToken, hashSessionToken } from '../auth/crypto.js';
import type {
  ImportCommitResponse,
  ItemDetail,
  ItemImageInfo,
  ItemSummary,
  LabeledValue,
  ParsedImport,
  PublicMeta,
} from '../types.js';
import { buildSearchText, cleanMultilineCellValue, stripAccentsAndLower } from '../utils/text.js';
import type { DataStore, PhotoFilter, SessionType } from './types.js';

export type { DataStore, PhotoFilter, SessionType };

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

interface ExistingItemRow {
  id: string;
  orden: number;
  codigo_patrimonial: string | null;
  denominacion: string;
  fields_json: string;
}

interface ItemRow {
  id: string;
  orden: number;
  codigo_patrimonial: string | null;
  denominacion: string;
  marca: string;
  modelo: string;
  tipo: string;
  color: string;
  serie: string;
  ancho: string;
  largo: string;
  alto: string;
  otros: string;
  situacion: string;
  estado: string;
  observacion: string;
  fields_json: string;
}

interface ItemSummaryQueryRow extends ItemRow {
  image_count: number;
  first_image_id: string | null;
}

interface ImageRow {
  id: string;
  item_id: string;
  sort_order: number;
}

function escapeLikeToken(token: string): string {
  return token.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function mapImageRow(row: ImageRow): ItemImageInfo {
  return {
    id: row.id,
    url: `/api/images/${row.id}?size=full`,
    thumbUrl: `/api/images/${row.id}?size=thumb`,
    order: row.sort_order,
  };
}

export class AppDatabase implements DataStore {
  public readonly engine = 'sqlite' as const;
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

  public getExportColumns(): string[] {
    const raw = this.getSetting('excel_columns');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {
        // Fallback abajo
      }
    }
    return [
      'N° DE ORDEN',
      'CÓDIGO PATRIMONIAL',
      'DENOMINACIÓN',
      'MARCA',
      'MODELO',
      'TIPO',
      'COLOR',
      'SERIE',
      'ANCHO (cm)',
      'LARGO (cm)',
      'ALTO (cm)',
      'OTROS',
      'SITUACIÓN',
      'ESTADO DE CONSERVACIÓN',
      'OBSERVACIÓN',
    ];
  }

  public listItemsForExport(): Array<{ fields: LabeledValue[]; imageCount: number }> {
    const rows = this.sqlite
      .prepare(
        `SELECT i.fields_json, COUNT(im.id) AS image_count
         FROM items i
         LEFT JOIN item_images im ON im.item_id = i.id
         GROUP BY i.id
         ORDER BY i.orden ASC, i.id ASC`
      )
      .all() as Array<{ fields_json: string; image_count: number }>;

    return rows.map((row) => {
      let fields: LabeledValue[] = [];
      try {
        fields = JSON.parse(row.fields_json) as LabeledValue[];
      } catch {
        fields = [];
      }
      return { fields, imageCount: row.image_count };
    });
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

  public listItems(params: {
    q: string;
    photos: PhotoFilter;
    page: number;
    pageSize: number;
  }): {
    items: ItemSummary[];
    total: number;
    counts: { none: number; partial: number; complete: number };
  } {
    const tokens = stripAccentsAndLower(params.q)
      .split(/\s+/)
      .filter((t) => t.length > 0);

    const whereClauses: string[] = [];
    const whereParams: string[] = [];

    for (const token of tokens) {
      whereClauses.push("i.search_text LIKE ? ESCAPE '\\'");
      whereParams.push(`%${escapeLikeToken(token)}%`);
    }

    const baseWhere = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countsRow = this.sqlite
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN img_cnt = 0 THEN 1 ELSE 0 END), 0) AS none_cnt,
          COALESCE(SUM(CASE WHEN img_cnt BETWEEN 1 AND 3 THEN 1 ELSE 0 END), 0) AS partial_cnt,
          COALESCE(SUM(CASE WHEN img_cnt >= 4 THEN 1 ELSE 0 END), 0) AS complete_cnt
         FROM (
           SELECT i.id, COUNT(im.id) AS img_cnt
           FROM items i
           LEFT JOIN item_images im ON im.item_id = i.id
           ${baseWhere}
           GROUP BY i.id
         )`
      )
      .get(...whereParams) as {
      none_cnt: number;
      partial_cnt: number;
      complete_cnt: number;
    };

    const counts = {
      none: countsRow.none_cnt,
      partial: countsRow.partial_cnt,
      complete: countsRow.complete_cnt,
    };

    let havingClause = '';
    if (params.photos === 'none') havingClause = 'HAVING image_count = 0';
    else if (params.photos === 'partial') havingClause = 'HAVING image_count BETWEEN 1 AND 3';
    else if (params.photos === 'complete') havingClause = 'HAVING image_count >= 4';

    const total =
      params.photos === 'all'
        ? counts.none + counts.partial + counts.complete
        : counts[params.photos];

    const offset = (params.page - 1) * params.pageSize;

    const rows = this.sqlite
      .prepare(
        `SELECT
          i.id, i.orden, i.codigo_patrimonial, i.denominacion, i.marca, i.modelo,
          i.serie, i.situacion, i.estado,
          COUNT(im.id) AS image_count,
          (SELECT id FROM item_images WHERE item_id = i.id ORDER BY sort_order ASC, created_at ASC LIMIT 1) AS first_image_id
         FROM items i
         LEFT JOIN item_images im ON im.item_id = i.id
         ${baseWhere}
         GROUP BY i.id
         ${havingClause}
         ORDER BY i.orden ASC, i.id ASC
         LIMIT ? OFFSET ?`
      )
      .all(...whereParams, params.pageSize, offset) as unknown as ItemSummaryQueryRow[];

    const items: ItemSummary[] = rows.map((row) => ({
      id: row.id,
      orden: row.orden,
      codigoPatrimonial: row.codigo_patrimonial,
      denominacion: row.denominacion,
      marca: row.marca,
      modelo: row.modelo,
      serie: row.serie,
      situacion: row.situacion,
      estado: row.estado,
      imageCount: row.image_count,
      thumbUrl: row.first_image_id ? `/api/images/${row.first_image_id}?size=thumb` : null,
    }));

    return { items, total, counts };
  }

  public getItemImages(itemId: string): ItemImageInfo[] {
    const rows = this.sqlite
      .prepare(
        'SELECT id, item_id, sort_order FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC'
      )
      .all(itemId) as unknown as ImageRow[];
    return rows.map(mapImageRow);
  }

  public getItemDetail(id: string): ItemDetail | null {
    const row = this.sqlite
      .prepare('SELECT * FROM items WHERE id = ?')
      .get(id) as unknown as ItemRow | undefined;
    if (!row) return null;
    return this.buildItemDetail(row);
  }

  public findPublicItem(query: string): ItemDetail | null {
    const trimmed = query.trim();
    let row: ItemRow | undefined;

    if (/^\d{12}$/.test(trimmed)) {
      row = this.sqlite
        .prepare('SELECT * FROM items WHERE codigo_patrimonial = ? LIMIT 1')
        .get(trimmed) as unknown as ItemRow | undefined;
    } else if (/^\d+$/.test(trimmed)) {
      const orden = Number.parseInt(trimmed, 10);
      if (orden > 0) {
        row = this.sqlite
          .prepare('SELECT * FROM items WHERE orden = ? LIMIT 1')
          .get(orden) as unknown as ItemRow | undefined;
      }
    }

    return row ? this.buildItemDetail(row) : null;
  }

  public getImageOwner(imageId: string): { id: string; itemId: string } | null {
    const row = this.sqlite
      .prepare('SELECT id, item_id FROM item_images WHERE id = ?')
      .get(imageId) as { id: string; item_id: string } | undefined;
    return row ? { id: row.id, itemId: row.item_id } : null;
  }

  private buildItemDetail(row: ItemRow): ItemDetail {
    let fields: LabeledValue[] = [];
    try {
      fields = JSON.parse(row.fields_json) as LabeledValue[];
    } catch {
      fields = [];
    }

    return {
      id: row.id,
      orden: row.orden,
      codigoPatrimonial: row.codigo_patrimonial,
      denominacion: row.denominacion,
      fields,
      general: this.getGeneralMeta(),
      images: this.getItemImages(row.id),
    };
  }

  public updateItemFields(
    id: string,
    patch: Record<string, string>,
    now = Date.now()
  ): ItemDetail | null {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const row = this.sqlite
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(id) as unknown as ItemRow | undefined;
      if (!row) {
        this.sqlite.exec('ROLLBACK');
        return null;
      }

      const fields = JSON.parse(row.fields_json) as LabeledValue[];
      const normalizedPatch = new Map<string, string>();
      for (const [k, v] of Object.entries(patch)) {
        normalizedPatch.set(stripAccentsAndLower(k), cleanMultilineCellValue(v));
      }

      const updatedFields = fields.map((field) => {
        if (Object.prototype.hasOwnProperty.call(patch, field.label)) {
          return { label: field.label, value: cleanMultilineCellValue(patch[field.label]!) };
        }
        const normLabel = stripAccentsAndLower(field.label);
        if (normalizedPatch.has(normLabel)) {
          return { label: field.label, value: normalizedPatch.get(normLabel)! };
        }
        return field;
      });

      const byNorm = new Map<string, string>();
      for (const f of updatedFields) {
        byNorm.set(stripAccentsAndLower(f.label), f.value);
      }

      const nextDenominacion = byNorm.get('denominacion') ?? row.denominacion;
      if (!nextDenominacion) {
        throw new ValidationError('La denominación no puede estar vacía');
      }

      const rawOrden = byNorm.get('n° de orden') ?? byNorm.get('nº de orden');
      let nextOrden = row.orden;
      if (rawOrden !== undefined && rawOrden !== '') {
        if (!/^\d+$/.test(rawOrden) || Number.parseInt(rawOrden, 10) <= 0) {
          throw new ValidationError('N° DE ORDEN debe ser un entero positivo');
        }
        nextOrden = Number.parseInt(rawOrden, 10);
      }

      const rawCode = byNorm.get('codigo patrimonial');
      const nextCode =
        rawCode !== undefined ? (rawCode.length > 0 ? rawCode : null) : row.codigo_patrimonial;
      const nextMarca = byNorm.get('marca') ?? row.marca;
      const nextModelo = byNorm.get('modelo') ?? row.modelo;
      const nextTipo = byNorm.get('tipo') ?? row.tipo;
      const nextColor = byNorm.get('color') ?? row.color;
      const nextSerie = byNorm.get('serie') ?? row.serie;
      const nextAncho = byNorm.get('ancho (cm)') ?? row.ancho;
      const nextLargo = byNorm.get('largo (cm)') ?? row.largo;
      const nextAlto = byNorm.get('alto (cm)') ?? row.alto;
      const nextOtros = byNorm.get('otros') ?? row.otros;
      const nextSituacion = byNorm.get('situacion') ?? row.situacion;
      const nextEstado = byNorm.get('estado de conservacion') ?? row.estado;
      const nextObservacion = byNorm.get('observacion') ?? row.observacion;

      const searchText = buildSearchText([
        nextOrden,
        nextCode,
        nextDenominacion,
        nextMarca,
        nextModelo,
        nextSerie,
        nextColor,
        ...updatedFields.map((f) => f.value),
      ]);

      this.sqlite
        .prepare(
          `UPDATE items SET
            orden = ?, codigo_patrimonial = ?, denominacion = ?, marca = ?, modelo = ?,
            tipo = ?, color = ?, serie = ?, ancho = ?, largo = ?, alto = ?, otros = ?,
            situacion = ?, estado = ?, observacion = ?, fields_json = ?, search_text = ?,
            updated_at = ?
           WHERE id = ?`
        )
        .run(
          nextOrden,
          nextCode,
          nextDenominacion,
          nextMarca,
          nextModelo,
          nextTipo,
          nextColor,
          nextSerie,
          nextAncho,
          nextLargo,
          nextAlto,
          nextOtros,
          nextSituacion,
          nextEstado,
          nextObservacion,
          JSON.stringify(updatedFields),
          searchText,
          now,
          id
        );

      this.sqlite.exec('COMMIT');
      return this.getItemDetail(id);
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  public getItemImageCount(itemId: string): number | null {
    const exists = this.sqlite
      .prepare('SELECT id FROM items WHERE id = ?')
      .get(itemId) as { id: string } | undefined;
    if (!exists) return null;

    const row = this.sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM item_images WHERE item_id = ?')
      .get(itemId) as { cnt: number };
    return row.cnt;
  }

  public addItemImages(
    itemId: string,
    imageIds: string[],
    maxImages = 4,
    now = Date.now()
  ):
    | { ok: true; images: ItemImageInfo[] }
    | { ok: false; reason: 'NOT_FOUND' | 'LIMIT'; current: number } {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const exists = this.sqlite
        .prepare('SELECT id FROM items WHERE id = ?')
        .get(itemId) as { id: string } | undefined;
      if (!exists) {
        this.sqlite.exec('ROLLBACK');
        return { ok: false, reason: 'NOT_FOUND', current: 0 };
      }

      const row = this.sqlite
        .prepare('SELECT COUNT(*) AS cnt FROM item_images WHERE item_id = ?')
        .get(itemId) as { cnt: number };

      if (row.cnt + imageIds.length > maxImages) {
        this.sqlite.exec('ROLLBACK');
        return { ok: false, reason: 'LIMIT', current: row.cnt };
      }

      const insertStmt = this.sqlite.prepare(
        'INSERT INTO item_images (id, item_id, sort_order, created_at) VALUES (?, ?, ?, ?)'
      );
      imageIds.forEach((imgId, idx) => {
        insertStmt.run(imgId, itemId, row.cnt + idx, now);
      });

      this.sqlite.exec('COMMIT');
      return { ok: true, images: this.getItemImages(itemId) };
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  public deleteItemImage(itemId: string, imageId: string): boolean {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const result = this.sqlite
        .prepare('DELETE FROM item_images WHERE id = ? AND item_id = ?')
        .run(imageId, itemId);
      if (result.changes === 0) {
        this.sqlite.exec('ROLLBACK');
        return false;
      }

      const remaining = this.sqlite
        .prepare(
          'SELECT id FROM item_images WHERE item_id = ? ORDER BY sort_order ASC, created_at ASC'
        )
        .all(itemId) as Array<{ id: string }>;

      const updateOrder = this.sqlite.prepare(
        'UPDATE item_images SET sort_order = ? WHERE id = ?'
      );
      remaining.forEach((img, idx) => {
        updateOrder.run(idx, img.id);
      });

      this.sqlite.exec('COMMIT');
      return true;
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  public reorderItemImages(
    itemId: string,
    imageIds: string[]
  ): { ok: true; images: ItemImageInfo[] } | { ok: false; reason: 'NOT_FOUND' | 'INVALID' } {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try {
      const exists = this.sqlite
        .prepare('SELECT id FROM items WHERE id = ?')
        .get(itemId) as { id: string } | undefined;
      if (!exists) {
        this.sqlite.exec('ROLLBACK');
        return { ok: false, reason: 'NOT_FOUND' };
      }

      const existing = this.sqlite
        .prepare('SELECT id FROM item_images WHERE item_id = ?')
        .all(itemId) as Array<{ id: string }>;

      const existingSet = new Set(existing.map((e) => e.id));
      const uniqueInput = new Set(imageIds);
      if (
        imageIds.length !== existing.length ||
        uniqueInput.size !== imageIds.length ||
        imageIds.some((id) => !existingSet.has(id))
      ) {
        this.sqlite.exec('ROLLBACK');
        return { ok: false, reason: 'INVALID' };
      }

      const updateStmt = this.sqlite.prepare(
        'UPDATE item_images SET sort_order = ? WHERE id = ? AND item_id = ?'
      );
      imageIds.forEach((imgId, idx) => {
        updateStmt.run(idx, imgId, itemId);
      });

      this.sqlite.exec('COMMIT');
      return { ok: true, images: this.getItemImages(itemId) };
    } catch (err) {
      this.sqlite.exec('ROLLBACK');
      throw err;
    }
  }

  public close(): void {
    this.sqlite.close();
  }
}
