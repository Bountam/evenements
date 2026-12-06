import type { Cell, SheetData } from 'write-excel-file/browser';

export type ExcelCellInput = string | number | boolean | null | undefined;

export interface ExcelSheetInput {
  name: string;
  rows: Array<Array<ExcelCellInput>>;
  colWidths?: number[];
}

function computeWidths(rows: Array<Array<ExcelCellInput>>): Array<{ width: number }> {
  if (rows.length === 0) return [];
  const colCount = Math.max(...rows.map((r) => r.length));
  const columns: Array<{ width: number }> = [];
  for (let c = 0; c < colCount; c++) {
    let maxLen = 10;
    for (let r = 0; r < rows.length; r++) {
      const val = rows[r]?.[c];
      const len = val !== undefined && val !== null ? String(val).length : 0;
      if (len > maxLen) maxLen = len;
    }
    columns.push({ width: Math.min(maxLen + 3, 45) });
  }
  return columns;
}

function toCell(value: ExcelCellInput): Cell {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { value, type: Number } : null;
  }
  if (typeof value === 'boolean') {
    return { value, type: Boolean };
  }
  return { value: String(value), type: String };
}

function toSheetData(rows: Array<Array<ExcelCellInput>>): SheetData {
  return rows.map((row) => row.map(toCell));
}

export async function buildXlsxBlob(sheets: ExcelSheetInput[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const formatted = sheets.map((s) => ({
    sheet: s.name.slice(0, 31),
    data: toSheetData(s.rows),
    columns: s.colWidths ? s.colWidths.map((width) => ({ width })) : computeWidths(s.rows)
  }));
  return writeXlsxFile(formatted).toBlob();
}

export async function readXlsxFirstSheet(
  input: ArrayBuffer | Uint8Array | Blob | File
): Promise<Array<Array<string | number | boolean | Date>>> {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(input);
  return rows.map((row) => row.map((cell) => (cell === null || cell === undefined ? '' : cell)));
}
