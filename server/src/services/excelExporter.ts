import ExcelJS from 'exceljs';
import type { DataStore } from '../db/types.js';

function getPhotoStatusLabel(count: number): 'Pendiente' | 'Parcial' | 'Completo' {
  if (count === 0) return 'Pendiente';
  if (count >= 4) return 'Completo';
  return 'Parcial';
}

export async function buildInventoryExportBuffer(db: DataStore): Promise<Buffer> {
  const columns = await db.getExportColumns();
  const rows = await db.listItemsForExport();

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Inventario');

  const headerRow = ws.addRow([...columns, 'N° FOTOS', 'ESTADO FOTOS']);
  headerRow.font = { bold: true };

  for (const item of rows) {
    const byLabel = new Map<string, string>();
    for (const f of item.fields) {
      byLabel.set(f.label, f.value);
    }

    const rowValues: Array<string | number> = columns.map((col, idx) => {
      const val = byLabel.get(col) ?? item.fields[idx]?.value ?? '';
      if (col === 'N° DE ORDEN' && /^\d+$/.test(val)) {
        return Number.parseInt(val, 10);
      }
      return val;
    });

    rowValues.push(item.imageCount, getPhotoStatusLabel(item.imageCount));
    const addedRow = ws.addRow(rowValues);

    // Conservar ceros iniciales y saltos de línea como texto explícito
    columns.forEach((col, idx) => {
      const cell = addedRow.getCell(idx + 1);
      if (typeof cell.value === 'string') {
        cell.numFmt = '@';
        if (cell.value.includes('\n')) {
          cell.alignment = { wrapText: true, vertical: 'top' };
        }
      }
      if (col === 'CÓDIGO PATRIMONIAL' && typeof cell.value === 'string') {
        cell.numFmt = '@';
      }
    });
  }

  columns.forEach((col, idx) => {
    const column = ws.getColumn(idx + 1);
    column.width = Math.max(12, Math.min(36, col.length + 4));
  });
  ws.getColumn(columns.length + 1).width = 12;
  ws.getColumn(columns.length + 2).width = 16;

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
