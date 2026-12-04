import crypto from 'node:crypto';
import { Pool, type PoolClient, type PoolConfig } from 'pg';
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
import { ValidationError } from './database.js';
import type { DataStore, PhotoFilter, SessionType } from './types.js';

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
  image_count: number | string;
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
    order: Number(row.sort_order),
  };
}

function shouldUseSsl(connectionString: string): boolean {
  if (/sslmode=disable/i.test(connectionString)) return false;
  if (/localhost|127\.0\.0\.1/i.test(connectionString)) return false;
  return true;
}

export class PostgresDatabase implements DataStore {
  public readonly engine = 'postgres' as const;
  public readonly storageDir: string;
  private readonly pool: Pool;
  private initPromise: Promise<void> | null = null;

  constructor(connectionString: string, storageDir: string, customPool?: Pool) {
    this.storageDir = storageDir;
    if (customPool) {
      this.pool = customPool;
    } else {
      const config: PoolConfig = {
        connectionString,
        max: 5,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 15_000,
        ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : undefined,
      };
      this.pool = new Pool(config);
    }
  }

  public async init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initSchema().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    await this.initPromise;
  }

  private async initSchema(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK(type IN ('admin', 'public')),
        expires_at BIGINT NOT NULL,
        created_at BIGINT NOT NULL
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
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_items_orden ON items(orden);
      CREATE INDEX IF NOT EXISTS idx_items_codigo ON items(codigo_patrimonial);

      CREATE TABLE IF NOT EXISTS item_images (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_item_images_item ON item_images(item_id, sort_order);
    `);
  }

  private async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  public async getSetting(key: string): Promise<string | null> {
    await this.init();
    const res = await this.pool.query<{ value: string }>(
      'SELECT value FROM settings WHERE key = $1',
      [key]
    );
    return res.rows[0]?.value ?? null;
  }

  public async setSetting(key: string, value: string): Promise<void> {
    await this.init();
    await this.pool.query(
      `INSERT INTO settings (key, value) VALUES ($1, $2)
       ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`,
      [key, value]
    );
  }

  public async needsSetup(): Promise<boolean> {
    const [adminHash, pinHash] = await Promise.all([
      this.getSetting('admin_password_hash'),
      this.getSetting('pin_hash'),
    ]);
    return !adminHash || !pinHash;
  }

  public async saveInitialCredentials(
    adminPasswordHash: string,
    pinHash: string
  ): Promise<boolean> {
    return this.withTransaction(async (client) => {
      await client.query('LOCK TABLE settings IN EXCLUSIVE MODE');
      const existing = await client.query<{ key: string }>(
        "SELECT key FROM settings WHERE key IN ('admin_password_hash', 'pin_hash')"
      );
      if (existing.rows.length >= 2) {
        return false;
      }
      await client.query(
        `INSERT INTO settings (key, value) VALUES ('admin_password_hash', $1)
         ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`,
        [adminPasswordHash]
      );
      await client.query(
        `INSERT INTO settings (key, value) VALUES ('pin_hash', $1)
         ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`,
        [pinHash]
      );
      return true;
    });
  }

  public async createSession(type: SessionType, ttlMs: number, now = Date.now()): Promise<string> {
    await this.init();
    await this.pruneExpiredSessions(now);
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    await this.pool.query(
      'INSERT INTO sessions (token_hash, type, expires_at, created_at) VALUES ($1, $2, $3, $4)',
      [tokenHash, type, now + ttlMs, now]
    );
    return rawToken;
  }

  public async hasValidSession(
    rawToken: string | undefined,
    expectedTypes: SessionType[],
    now = Date.now()
  ): Promise<boolean> {
    if (!rawToken || expectedTypes.length === 0) return false;
    await this.init();
    const tokenHash = hashSessionToken(rawToken);
    const res = await this.pool.query<{ expires_at: string | number }>(
      'SELECT expires_at FROM sessions WHERE token_hash = $1 AND type = ANY($2::text[])',
      [tokenHash, expectedTypes]
    );
    const row = res.rows[0];
    if (!row) return false;
    if (Number(row.expires_at) <= now) {
      await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
      return false;
    }
    return true;
  }

  public async deleteSession(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.init();
    const tokenHash = hashSessionToken(rawToken);
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  public async pruneExpiredSessions(now = Date.now()): Promise<void> {
    await this.init();
    await this.pool.query('DELETE FROM sessions WHERE expires_at <= $1', [now]);
  }

  public async getPublicMeta(): Promise<PublicMeta | null> {
    const raw = await this.getSetting('public_meta');
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PublicMeta;
    } catch {
      return null;
    }
  }

  public async getGeneralMeta(): Promise<LabeledValue[]> {
    const raw = await this.getSetting('general_meta');
    if (!raw) return [];
    try {
      return JSON.parse(raw) as LabeledValue[];
    } catch {
      return [];
    }
  }

  public async getExportColumns(): Promise<string[]> {
    const raw = await this.getSetting('excel_columns');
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

  public async listItemsForExport(): Promise<Array<{ fields: LabeledValue[]; imageCount: number }>> {
    await this.init();
    const res = await this.pool.query<{ fields_json: string; image_count: string | number }>(
      `SELECT i.fields_json, COUNT(im.id) AS image_count
       FROM items i
       LEFT JOIN item_images im ON im.item_id = i.id
       GROUP BY i.id
       ORDER BY i.orden ASC, i.id ASC`
    );

    return res.rows.map((row) => {
      let fields: LabeledValue[] = [];
      try {
        fields = JSON.parse(row.fields_json) as LabeledValue[];
      } catch {
        fields = [];
      }
      return { fields, imageCount: Number(row.image_count) };
    });
  }

  public async commitImport(parsed: ParsedImport, now = Date.now()): Promise<ImportCommitResponse> {
    return this.withTransaction(async (client) => {
      const existingRes = await client.query<ExistingItemRow>(
        'SELECT id, orden, codigo_patrimonial, denominacion, fields_json FROM items'
      );

      const byCode = new Map<string, ExistingItemRow>();
      const byOrdenDenom = new Map<string, ExistingItemRow>();

      for (const row of existingRes.rows) {
        if (row.codigo_patrimonial) {
          byCode.set(row.codigo_patrimonial, row);
        }
        const key = `${row.orden}::${stripAccentsAndLower(row.denominacion)}`;
        if (!byOrdenDenom.has(key)) {
          byOrdenDenom.set(key, row);
        }
      }

      const matchedIds = new Set<string>();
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
            Number(existing.orden) === item.orden &&
            existing.codigo_patrimonial === item.codigoPatrimonial &&
            existing.denominacion === item.denominacion &&
            existing.fields_json === fieldsJson;

          if (sameContent) {
            unchanged += 1;
          } else {
            await client.query(
              `UPDATE items SET
                orden = $1, codigo_patrimonial = $2, denominacion = $3, marca = $4, modelo = $5,
                tipo = $6, color = $7, serie = $8, ancho = $9, largo = $10, alto = $11, otros = $12,
                situacion = $13, estado = $14, observacion = $15, fields_json = $16, search_text = $17,
                updated_at = $18
               WHERE id = $19`,
              [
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
                existing.id,
              ]
            );
            updated += 1;
          }
        } else {
          await client.query(
            `INSERT INTO items (
              id, orden, codigo_patrimonial, denominacion, marca, modelo, tipo, color, serie,
              ancho, largo, alto, otros, situacion, estado, observacion,
              fields_json, search_text, created_at, updated_at
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20
            )`,
            [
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
              now,
            ]
          );
          created += 1;
        }
      }

      const upsertSetting = `
        INSERT INTO settings (key, value) VALUES ($1, $2)
        ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value
      `;
      await client.query(upsertSetting, ['public_meta', JSON.stringify(parsed.meta)]);
      await client.query(upsertSetting, ['general_meta', JSON.stringify(parsed.general)]);
      await client.query(upsertSetting, [
        'excel_columns',
        JSON.stringify(parsed.columns.map((c) => c.label)),
      ]);

      const countRes = await client.query<{ cnt: string | number }>(
        'SELECT COUNT(*) AS cnt FROM items'
      );

      return {
        created,
        updated,
        unchanged,
        totalItems: Number(countRes.rows[0]?.cnt ?? 0),
        warnings: parsed.warnings,
      };
    });
  }

  public async listItems(params: {
    q: string;
    photos: PhotoFilter;
    page: number;
    pageSize: number;
  }): Promise<{
    items: ItemSummary[];
    total: number;
    counts: { none: number; partial: number; complete: number };
  }> {
    await this.init();
    const tokens = stripAccentsAndLower(params.q)
      .split(/\s+/)
      .filter((t) => t.length > 0);

    const whereClauses: string[] = [];
    const whereParams: string[] = [];

    tokens.forEach((token, idx) => {
      whereClauses.push(`i.search_text LIKE $${idx + 1} ESCAPE '\\'`);
      whereParams.push(`%${escapeLikeToken(token)}%`);
    });

    const baseWhere = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countsRes = await this.pool.query<{
      none_cnt: string | number;
      partial_cnt: string | number;
      complete_cnt: string | number;
    }>(
      `SELECT
        COALESCE(SUM(CASE WHEN sub.img_cnt = 0 THEN 1 ELSE 0 END), 0) AS none_cnt,
        COALESCE(SUM(CASE WHEN sub.img_cnt BETWEEN 1 AND 3 THEN 1 ELSE 0 END), 0) AS partial_cnt,
        COALESCE(SUM(CASE WHEN sub.img_cnt >= 4 THEN 1 ELSE 0 END), 0) AS complete_cnt
       FROM (
         SELECT i.id, COUNT(im.id) AS img_cnt
         FROM items i
         LEFT JOIN item_images im ON im.item_id = i.id
         ${baseWhere}
         GROUP BY i.id
       ) AS sub`,
      whereParams
    );

    const countsRow = countsRes.rows[0] ?? { none_cnt: 0, partial_cnt: 0, complete_cnt: 0 };
    const counts = {
      none: Number(countsRow.none_cnt),
      partial: Number(countsRow.partial_cnt),
      complete: Number(countsRow.complete_cnt),
    };

    let havingClause = '';
    if (params.photos === 'none') havingClause = 'HAVING COUNT(im.id) = 0';
    else if (params.photos === 'partial') havingClause = 'HAVING COUNT(im.id) BETWEEN 1 AND 3';
    else if (params.photos === 'complete') havingClause = 'HAVING COUNT(im.id) >= 4';

    const total =
      params.photos === 'all'
        ? counts.none + counts.partial + counts.complete
        : counts[params.photos];

    const offset = (params.page - 1) * params.pageSize;
    const limitIdx = whereParams.length + 1;
    const offsetIdx = whereParams.length + 2;

    const rowsRes = await this.pool.query<ItemSummaryQueryRow>(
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
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      [...whereParams, params.pageSize, offset]
    );

    const items: ItemSummary[] = rowsRes.rows.map((row) => ({
      id: row.id,
      orden: Number(row.orden),
      codigoPatrimonial: row.codigo_patrimonial,
      denominacion: row.denominacion,
      marca: row.marca,
      modelo: row.modelo,
      serie: row.serie,
      situacion: row.situacion,
      estado: row.estado,
      imageCount: Number(row.image_count),
      thumbUrl: row.first_image_id ? `/api/images/${row.first_image_id}?size=thumb` : null,
    }));

    return { items, total, counts };
  }

  public async getItemImages(itemId: string): Promise<ItemImageInfo[]> {
    await this.init();
    const res = await this.pool.query<ImageRow>(
      'SELECT id, item_id, sort_order FROM item_images WHERE item_id = $1 ORDER BY sort_order ASC, created_at ASC',
      [itemId]
    );
    return res.rows.map(mapImageRow);
  }

  public async getItemDetail(id: string): Promise<ItemDetail | null> {
    await this.init();
    const res = await this.pool.query<ItemRow>('SELECT * FROM items WHERE id = $1', [id]);
    const row = res.rows[0];
    if (!row) return null;
    return this.buildItemDetail(row);
  }

  public async findPublicItem(query: string): Promise<ItemDetail | null> {
    await this.init();
    const trimmed = query.trim();
    let row: ItemRow | undefined;

    if (/^\d{12}$/.test(trimmed)) {
      const res = await this.pool.query<ItemRow>(
        'SELECT * FROM items WHERE codigo_patrimonial = $1 LIMIT 1',
        [trimmed]
      );
      row = res.rows[0];
    } else if (/^\d+$/.test(trimmed)) {
      const orden = Number.parseInt(trimmed, 10);
      if (orden > 0) {
        const res = await this.pool.query<ItemRow>(
          'SELECT * FROM items WHERE orden = $1 LIMIT 1',
          [orden]
        );
        row = res.rows[0];
      }
    }

    return row ? this.buildItemDetail(row) : null;
  }

  public async getImageOwner(imageId: string): Promise<{ id: string; itemId: string } | null> {
    await this.init();
    const res = await this.pool.query<{ id: string; item_id: string }>(
      'SELECT id, item_id FROM item_images WHERE id = $1',
      [imageId]
    );
    const row = res.rows[0];
    return row ? { id: row.id, itemId: row.item_id } : null;
  }

  private async buildItemDetail(row: ItemRow): Promise<ItemDetail> {
    let fields: LabeledValue[] = [];
    try {
      fields = JSON.parse(row.fields_json) as LabeledValue[];
    } catch {
      fields = [];
    }

    const [general, images] = await Promise.all([
      this.getGeneralMeta(),
      this.getItemImages(row.id),
    ]);

    return {
      id: row.id,
      orden: Number(row.orden),
      codigoPatrimonial: row.codigo_patrimonial,
      denominacion: row.denominacion,
      fields,
      general,
      images,
    };
  }

  public async updateItemFields(
    id: string,
    patch: Record<string, string>,
    now = Date.now()
  ): Promise<ItemDetail | null> {
    const updated = await this.withTransaction(async (client) => {
      const res = await client.query<ItemRow>('SELECT * FROM items WHERE id = $1 FOR UPDATE', [id]);
      const row = res.rows[0];
      if (!row) return false;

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
      let nextOrden = Number(row.orden);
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

      await client.query(
        `UPDATE items SET
          orden = $1, codigo_patrimonial = $2, denominacion = $3, marca = $4, modelo = $5,
          tipo = $6, color = $7, serie = $8, ancho = $9, largo = $10, alto = $11, otros = $12,
          situacion = $13, estado = $14, observacion = $15, fields_json = $16, search_text = $17,
          updated_at = $18
         WHERE id = $19`,
        [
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
          id,
        ]
      );
      return true;
    });

    if (!updated) return null;
    return this.getItemDetail(id);
  }

  public async getItemImageCount(itemId: string): Promise<number | null> {
    await this.init();
    const existsRes = await this.pool.query<{ id: string }>(
      'SELECT id FROM items WHERE id = $1',
      [itemId]
    );
    if (existsRes.rows.length === 0) return null;

    const countRes = await this.pool.query<{ cnt: string | number }>(
      'SELECT COUNT(*) AS cnt FROM item_images WHERE item_id = $1',
      [itemId]
    );
    return Number(countRes.rows[0]?.cnt ?? 0);
  }

  public async addItemImages(
    itemId: string,
    imageIds: string[],
    maxImages = 4,
    now = Date.now()
  ): Promise<
    | { ok: true; images: ItemImageInfo[] }
    | { ok: false; reason: 'NOT_FOUND' | 'LIMIT'; current: number }
  > {
    const res = await this.withTransaction(async (client) => {
      const existsRes = await client.query<{ id: string }>(
        'SELECT id FROM items WHERE id = $1 FOR UPDATE',
        [itemId]
      );
      if (existsRes.rows.length === 0) {
        return { ok: false as const, reason: 'NOT_FOUND' as const, current: 0 };
      }

      const countRes = await client.query<{ cnt: string | number }>(
        'SELECT COUNT(*) AS cnt FROM item_images WHERE item_id = $1',
        [itemId]
      );
      const current = Number(countRes.rows[0]?.cnt ?? 0);

      if (current + imageIds.length > maxImages) {
        return { ok: false as const, reason: 'LIMIT' as const, current };
      }

      for (let idx = 0; idx < imageIds.length; idx++) {
        await client.query(
          'INSERT INTO item_images (id, item_id, sort_order, created_at) VALUES ($1, $2, $3, $4)',
          [imageIds[idx], itemId, current + idx, now]
        );
      }

      const imgsRes = await client.query<ImageRow>(
        'SELECT id, item_id, sort_order FROM item_images WHERE item_id = $1 ORDER BY sort_order ASC, created_at ASC',
        [itemId]
      );
      return { ok: true as const, images: imgsRes.rows.map(mapImageRow) };
    });

    return res;
  }

  public async deleteItemImage(itemId: string, imageId: string): Promise<boolean> {
    return this.withTransaction(async (client) => {
      const delRes = await client.query(
        'DELETE FROM item_images WHERE id = $1 AND item_id = $2',
        [imageId, itemId]
      );
      if (!delRes.rowCount || delRes.rowCount === 0) {
        return false;
      }

      const remRes = await client.query<{ id: string }>(
        'SELECT id FROM item_images WHERE item_id = $1 ORDER BY sort_order ASC, created_at ASC',
        [itemId]
      );

      for (let idx = 0; idx < remRes.rows.length; idx++) {
        await client.query('UPDATE item_images SET sort_order = $1 WHERE id = $2', [
          idx,
          remRes.rows[idx]!.id,
        ]);
      }

      return true;
    });
  }

  public async reorderItemImages(
    itemId: string,
    imageIds: string[]
  ): Promise<
    { ok: true; images: ItemImageInfo[] } | { ok: false; reason: 'NOT_FOUND' | 'INVALID' }
  > {
    return this.withTransaction(async (client) => {
      const existsRes = await client.query<{ id: string }>(
        'SELECT id FROM items WHERE id = $1 FOR UPDATE',
        [itemId]
      );
      if (existsRes.rows.length === 0) {
        return { ok: false as const, reason: 'NOT_FOUND' as const };
      }

      const existingRes = await client.query<{ id: string }>(
        'SELECT id FROM item_images WHERE item_id = $1',
        [itemId]
      );

      const existingSet = new Set(existingRes.rows.map((e) => e.id));
      const uniqueInput = new Set(imageIds);
      if (
        imageIds.length !== existingRes.rows.length ||
        uniqueInput.size !== imageIds.length ||
        imageIds.some((id) => !existingSet.has(id))
      ) {
        return { ok: false as const, reason: 'INVALID' as const };
      }

      for (let idx = 0; idx < imageIds.length; idx++) {
        await client.query(
          'UPDATE item_images SET sort_order = $1 WHERE id = $2 AND item_id = $3',
          [idx, imageIds[idx], itemId]
        );
      }

      const imgsRes = await client.query<ImageRow>(
        'SELECT id, item_id, sort_order FROM item_images WHERE item_id = $1 ORDER BY sort_order ASC, created_at ASC',
        [itemId]
      );
      return { ok: true as const, images: imgsRes.rows.map(mapImageRow) };
    });
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
