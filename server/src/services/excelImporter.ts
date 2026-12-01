import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import type {
  ColumnInfo,
  ImportPreviewResponse,
  ItemSummary,
  LabeledValue,
  ParsedImport,
  ParsedImportItem,
  PublicMeta,
  SheetInfo,
} from '../types.js';
import {
  buildSearchText,
  cleanMultilineCellValue,
  normalizeWhitespaceCollapse,
  stripAccentsAndLower,
} from '../utils/text.js';

export class ImportValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportValidationError';
  }
}

const DNI_REGEX = /(?:^|[^a-z])d\.?n\.?i\.?(?:[^a-z]|$)/i;
const IGNORED_GROUP_LABELS = new Set(['descripcion', 'dimensiones']);
const PREVIEW_TTL_MS = 10 * 60 * 1000;
const MAX_CACHED_PREVIEWS = 50;

const CANONICAL_COLUMN_MAP: Array<{ match: RegExp; key: string; cleanLabel?: string }> = [
  { match: /^n[°º]?\s*de\s+orden$/, key: 'orden', cleanLabel: 'N° DE ORDEN' },
  { match: /^codigo\s+patrimonial$/, key: 'codigoPatrimonial' },
  { match: /^denominacion$/, key: 'denominacion' },
  { match: /^marca$/, key: 'marca' },
  { match: /^modelo$/, key: 'modelo' },
  { match: /^tipo$/, key: 'tipo' },
  { match: /^color$/, key: 'color' },
  { match: /^serie$/, key: 'serie' },
  { match: /^ancho\s*\(cm\)$/, key: 'ancho' },
  { match: /^largo\s*\(cm\)$/, key: 'largo' },
  { match: /^alto\s*\(cm\)$/, key: 'alto' },
  { match: /^otros$/, key: 'otros' },
  { match: /^situacion$/, key: 'situacion' },
  { match: /^estado\s+de\s+conservacion$/, key: 'estado' },
  { match: /^observacion$/, key: 'observacion' },
];

function extractRawCellValue(value: ExcelJS.CellValue, numFmt?: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (Number.isInteger(value) && numFmt && /^0+$/.test(numFmt.trim())) {
      return String(value).padStart(numFmt.trim().length, '0');
    }
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return value.toISOString().slice(0, 10);

  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text ?? '').join('');
    }
    if ('result' in value && value.result !== undefined) {
      return extractRawCellValue(value.result as ExcelJS.CellValue, numFmt);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
  }
  return String(value);
}

function getCellCleanString(ws: ExcelJS.Worksheet, row: number, col: number): string {
  const cell = ws.getRow(row).getCell(col);
  const raw = extractRawCellValue(cell.value, cell.numFmt);
  return cleanMultilineCellValue(raw);
}

function getCellHeaderLabel(ws: ExcelJS.Worksheet, row: number, col: number): string {
  const cell = ws.getRow(row).getCell(col);
  const raw = normalizeWhitespaceCollapse(extractRawCellValue(cell.value, cell.numFmt));
  if (!raw) return '';
  const stripped = raw.replace(/\s*\(\d+\)\s*$/, '').trim();
  const normalized = stripAccentsAndLower(stripped);
  if (IGNORED_GROUP_LABELS.has(normalized)) return '';
  return stripped;
}

function isPositiveIntegerCell(ws: ExcelJS.Worksheet, row: number, col: number): number | null {
  const cell = ws.getRow(row).getCell(col);
  const val = cell.value;
  if (typeof val === 'number') {
    return Number.isInteger(val) && val > 0 ? val : null;
  }
  const text = cleanMultilineCellValue(extractRawCellValue(val, cell.numFmt));
  if (/^\d+$/.test(text)) {
    const parsed = Number.parseInt(text, 10);
    return parsed > 0 ? parsed : null;
  }
  return null;
}

function findHeaderRow(ws: ExcelJS.Worksheet): { headerRow: number; isStandard: boolean } {
  const maxScan = Math.min(40, ws.rowCount);
  for (let r = 1; r <= maxScan; r += 1) {
    const row = ws.getRow(r);
    const maxCol = Math.min(30, Math.max(ws.columnCount, row.cellCount));
    for (let c = 1; c <= maxCol; c += 1) {
      const label = getCellHeaderLabel(ws, r, c);
      if (!label) continue;
      if (/^n[°º]?\s*de\s+orden$/.test(stripAccentsAndLower(label))) {
        return { headerRow: r, isStandard: true };
      }
    }
  }

  for (let r = 1; r <= maxScan; r += 1) {
    const row = ws.getRow(r);
    const maxCol = Math.min(30, Math.max(ws.columnCount, row.cellCount));
    let textCells = 0;
    for (let c = 1; c <= maxCol; c += 1) {
      const cell = row.getCell(c);
      if (cell.master !== cell) continue;
      const text = getCellHeaderLabel(ws, r, c);
      if (text.length > 0 && Number.isNaN(Number(text))) {
        textCells += 1;
      }
    }
    if (textCells >= 3) {
      return { headerRow: r, isStandard: false };
    }
  }

  throw new ImportValidationError(
    'No se encontró una fila de cabecera válida en las primeras 40 filas'
  );
}

function mapColumnKey(label: string, colIndex: number): { key: string; label: string } {
  const normalized = stripAccentsAndLower(label);
  for (const entry of CANONICAL_COLUMN_MAP) {
    if (entry.match.test(normalized)) {
      return { key: entry.key, label: entry.cleanLabel ?? label };
    }
  }
  return { key: `col_${colIndex}`, label };
}

function extractMetadataAndGeneral(
  ws: ExcelJS.Worksheet,
  headerRow: number
): { meta: PublicMeta; general: LabeledValue[] } {
  const scanEnd = Math.max(0, headerRow - 1);
  const maxCol = Math.min(25, ws.columnCount || 15);
  const labelCols = new Set<number>();

  let title = '';
  let entity = '';
  let institution = '';

  for (let r = 1; r <= scanEnd; r += 1) {
    for (let c = 1; c <= maxCol; c += 1) {
      const cell = ws.getRow(r).getCell(c);
      if (cell.master !== cell) continue;
      const text = normalizeWhitespaceCollapse(extractRawCellValue(cell.value, cell.numFmt));
      if (!text) continue;
      const norm = stripAccentsAndLower(text);

      if (!title && norm.includes('inventario')) {
        title = text;
      } else if (
        !entity &&
        /(unidad de gestion|ugel|direccion regional|ministerio|gerencia)/.test(norm)
      ) {
        entity = text;
      }

      if (
        text.endsWith(':') ||
        /^i\.?e\.?$/i.test(text) ||
        norm === 'apellidos y nombres' ||
        DNI_REGEX.test(norm)
      ) {
        labelCols.add(c);
      }
    }
  }

  const rawEntries: Array<{ normLabel: string; label: string; value: string }> = [];
  let currentSection = '';

  for (let r = 1; r <= scanEnd; r += 1) {
    for (let c = 1; c <= maxCol; c += 1) {
      const cell = ws.getRow(r).getCell(c);
      if (cell.master !== cell) continue;
      const text = normalizeWhitespaceCollapse(extractRawCellValue(cell.value, cell.numFmt));
      if (!text) continue;

      const isIE = /^i\.?e\.?$/i.test(text);
      const isColonLabel = text.endsWith(':');
      if (!isIE && !isColonLabel) continue;

      const rawLabel = text.replace(/:$/, '').trim();
      const normLabel = stripAccentsAndLower(rawLabel);

      if (DNI_REGEX.test(normLabel) || normLabel.includes('tipo de verificacion')) {
        continue;
      }
      if (normLabel.includes('personal inventariador')) {
        currentSection = 'inventariador';
        continue;
      }
      if (normLabel === 'usuario') {
        currentSection = 'usuario';
      }

      // Buscar la siguiente celda no vacía a la derecha antes de otra columna de etiquetas
      let foundValue = '';
      for (let c2 = c + 1; c2 <= maxCol; c2 += 1) {
        const rightCell = ws.getRow(r).getCell(c2);
        if (rightCell.master === cell) continue;
        if (labelCols.has(c2)) break;
        const candidate = normalizeWhitespaceCollapse(
          extractRawCellValue(rightCell.value, rightCell.numFmt)
        );
        if (candidate && candidate !== '-') {
          if (!DNI_REGEX.test(candidate)) {
            foundValue = candidate;
          }
          break;
        }
      }

      if (normLabel === 'usuario' && !foundValue) {
        continue;
      }

      if (isIE) {
        institution = foundValue;
        rawEntries.push({ normLabel: 'ie', label: 'I.E.', value: foundValue });
      } else if (normLabel === 'apellidos y nombres') {
        if (currentSection === 'inventariador' && c > 1) continue;
        rawEntries.push({
          normLabel: 'usuario',
          label: 'Usuario – Apellidos y nombres',
          value: foundValue,
        });
      } else if (normLabel.includes('organo') || normLabel.includes('unidad organica')) {
        rawEntries.push({
          normLabel: 'organo',
          label: 'Órgano o unidad orgánica',
          value: foundValue,
        });
      } else if (normLabel.includes('ubicacion fisica')) {
        rawEntries.push({
          normLabel: 'ubicacion',
          label: 'Ubicación física',
          value: foundValue,
        });
      } else if (foundValue) {
        rawEntries.push({ normLabel, label: rawLabel, value: foundValue });
      }
    }
  }

  // Filtrar cualquier rastro de DNI en etiquetas o valores
  const general: LabeledValue[] = rawEntries
    .filter(
      (entry) => !DNI_REGEX.test(entry.label) && !DNI_REGEX.test(entry.value)
    )
    .map(({ label, value }) => ({ label, value }));

  return {
    meta: {
      title: title || 'INVENTARIO PATRIMONIAL',
      entity,
      institution,
    },
    general,
  };
}

function resolveKeyColumnIndex(
  columns: Array<{ colIndex: number; key: string; label: string }>,
  requestedKey?: string
): number | null {
  if (!requestedKey) return null;
  const trimmed = requestedKey.trim();
  const norm = stripAccentsAndLower(trimmed);

  for (const col of columns) {
    if (col.key === trimmed || stripAccentsAndLower(col.label) === norm) {
      return col.colIndex;
    }
  }

  if (/^[A-Z]+$/i.test(trimmed)) {
    let idx = 0;
    for (const ch of trimmed.toUpperCase()) {
      idx = idx * 26 + (ch.charCodeAt(0) - 64);
    }
    return columns.some((c) => c.colIndex === idx) ? idx : null;
  }

  return null;
}

export async function parseExcelBuffer(
  buffer: Buffer,
  options?: { sheet?: string; keyColumn?: string }
): Promise<ParsedImport> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw new ImportValidationError('El archivo no es un libro Excel (.xlsx) válido');
  }

  const sheets: SheetInfo[] = wb.worksheets.map((ws) => ({
    name: ws.name,
    hidden: ws.state !== 'visible',
  }));

  let targetWs: ExcelJS.Worksheet | undefined;
  if (options?.sheet) {
    targetWs = wb.worksheets.find((ws) => ws.name === options.sheet);
    if (!targetWs) {
      throw new ImportValidationError(`La hoja "${options.sheet}" no existe`);
    }
    if (targetWs.state !== 'visible') {
      throw new ImportValidationError(`La hoja "${options.sheet}" está oculta y no puede importarse`);
    }
  } else {
    targetWs = wb.worksheets.find((ws) => ws.state === 'visible');
  }

  if (!targetWs) {
    throw new ImportValidationError('El libro no contiene hojas visibles');
  }

  const { headerRow, isStandard } = findHeaderRow(targetWs);
  const warnings: string[] = [];

  let dataStartRow = headerRow + 1;
  const maxCol = Math.min(30, targetWs.columnCount || 15);
  const rawColumns: Array<{ colIndex: number; key: string; label: string }> = [];

  if (isStandard) {
    const hasRow1Header =
      headerRow + 1 <= targetWs.rowCount && isPositiveIntegerCell(targetWs, headerRow + 1, 1) === null;
    const hasRow2Header =
      hasRow1Header &&
      headerRow + 2 <= targetWs.rowCount &&
      isPositiveIntegerCell(targetWs, headerRow + 2, 1) === null;

    dataStartRow = headerRow + 1 + (hasRow1Header ? 1 : 0) + (hasRow2Header ? 1 : 0);

    for (let c = 1; c <= maxCol; c += 1) {
      const t0 = getCellHeaderLabel(targetWs, headerRow, c);
      const t1 = hasRow1Header ? getCellHeaderLabel(targetWs, headerRow + 1, c) : '';
      const t2 = hasRow2Header ? getCellHeaderLabel(targetWs, headerRow + 2, c) : '';
      const rawLabel = t2 || t1 || t0;
      if (!rawLabel) continue;
      const mapped = mapColumnKey(rawLabel, c);
      rawColumns.push({ colIndex: c, key: mapped.key, label: mapped.label });
    }
  } else {
    warnings.push(
      'No se detectó la cabecera estándar "N° DE ORDEN"; usando detección automática de columnas'
    );
    for (let c = 1; c <= maxCol; c += 1) {
      const rawLabel = getCellHeaderLabel(targetWs, headerRow, c);
      if (!rawLabel) continue;
      const mapped = mapColumnKey(rawLabel, c);
      rawColumns.push({ colIndex: c, key: mapped.key, label: mapped.label });
    }
  }

  if (rawColumns.length === 0) {
    throw new ImportValidationError('No se encontraron columnas válidas en la cabecera');
  }

  const columns: ColumnInfo[] = rawColumns.map(({ key, label }) => ({ key, label }));
  const { meta, general } = extractMetadataAndGeneral(targetWs, headerRow);

  const keyColOverride = resolveKeyColumnIndex(rawColumns, options?.keyColumn);
  const denomCol =
    rawColumns.find((c) => c.key === 'denominacion')?.colIndex ??
    rawColumns.find((c) => /nombre|descrip|bien/i.test(c.label))?.colIndex ??
    rawColumns[1]?.colIndex ??
    rawColumns[0]!.colIndex;

  const codeCol =
    keyColOverride ??
    rawColumns.find((c) => c.key === 'codigoPatrimonial')?.colIndex ??
    rawColumns.find((c) => /codigo/i.test(stripAccentsAndLower(c.label)))?.colIndex ??
    null;

  const items: ParsedImportItem[] = [];
  const seenCodes = new Set<string>();
  let fallbackOrden = 1;

  for (let r = dataStartRow; r <= targetWs.rowCount; r += 1) {
    let orden: number | null = null;
    let denom = '';

    if (isStandard) {
      orden = isPositiveIntegerCell(targetWs, r, 1);
      denom = getCellCleanString(targetWs, r, 3);
      if (orden === null || !denom) continue;
    } else {
      const keyVal = keyColOverride ? getCellCleanString(targetWs, r, keyColOverride) : '';
      denom = getCellCleanString(targetWs, r, denomCol);
      if (!keyVal && !denom) continue;
      const maybeOrden = isPositiveIntegerCell(targetWs, r, rawColumns[0]!.colIndex);
      orden = maybeOrden ?? fallbackOrden;
      fallbackOrden += 1;
      if (!denom) denom = keyVal;
    }

    const fields: LabeledValue[] = [];
    const byKey = new Map<string, string>();

    for (const col of rawColumns) {
      const value = getCellCleanString(targetWs, r, col.colIndex);
      fields.push({ label: col.label, value });
      byKey.set(col.key, value);
    }

    const rawCode = codeCol ? getCellCleanString(targetWs, r, codeCol) : byKey.get('codigoPatrimonial') ?? '';
    const codigoPatrimonial = rawCode.length > 0 ? rawCode : null;

    if (codigoPatrimonial) {
      if (seenCodes.has(codigoPatrimonial)) {
        warnings.push(`Código patrimonial duplicado en fila ${r}: ${codigoPatrimonial}`);
      }
      seenCodes.add(codigoPatrimonial);
    }

    const marca = byKey.get('marca') ?? '';
    const modelo = byKey.get('modelo') ?? '';
    const tipo = byKey.get('tipo') ?? '';
    const color = byKey.get('color') ?? '';
    const serie = byKey.get('serie') ?? '';
    const ancho = byKey.get('ancho') ?? '';
    const largo = byKey.get('largo') ?? '';
    const alto = byKey.get('alto') ?? '';
    const otros = byKey.get('otros') ?? '';
    const situacion = byKey.get('situacion') ?? '';
    const estado = byKey.get('estado') ?? '';
    const observacion = byKey.get('observacion') ?? '';

    const searchText = buildSearchText([
      orden,
      codigoPatrimonial,
      denom,
      marca,
      modelo,
      serie,
      color,
      ...fields.map((f) => f.value),
    ]);

    items.push({
      orden,
      codigoPatrimonial,
      denominacion: denom,
      marca,
      modelo,
      tipo,
      color,
      serie,
      ancho,
      largo,
      alto,
      otros,
      situacion,
      estado,
      observacion,
      fields,
      searchText,
    });
  }

  if (items.length === 0) {
    throw new ImportValidationError('No se encontraron ítems válidos en la hoja seleccionada');
  }

  return {
    sheets,
    sheet: targetWs.name,
    headerRow,
    columns,
    meta,
    general,
    items,
    warnings,
  };
}

export class ImportPreviewStore {
  private readonly store = new Map<string, { data: ParsedImport; expiresAt: number }>();

  public save(data: ParsedImport, now = Date.now()): ImportPreviewResponse {
    this.prune(now);
    if (this.store.size >= MAX_CACHED_PREVIEWS) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }

    const importId = crypto.randomUUID();
    this.store.set(importId, { data, expiresAt: now + PREVIEW_TTL_MS });

    const sample: ItemSummary[] = data.items.slice(0, 5).map((item, idx) => ({
      id: `preview-${idx + 1}`,
      orden: item.orden,
      codigoPatrimonial: item.codigoPatrimonial,
      denominacion: item.denominacion,
      marca: item.marca,
      modelo: item.modelo,
      serie: item.serie,
      situacion: item.situacion,
      estado: item.estado,
      imageCount: 0,
      thumbUrl: null,
    }));

    return {
      importId,
      sheets: data.sheets,
      sheet: data.sheet,
      headerRow: data.headerRow,
      columns: data.columns,
      itemCount: data.items.length,
      general: data.general,
      sample,
      warnings: data.warnings,
    };
  }

  public get(importId: string, now = Date.now()): ParsedImport | null {
    this.prune(now);
    const entry = this.store.get(importId);
    if (!entry || entry.expiresAt <= now) {
      this.store.delete(importId);
      return null;
    }
    return entry.data;
  }

  private prune(now: number): void {
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(key);
      }
    }
  }
}
