import ExcelJS from 'exceljs';
import type { Db } from '../../lib/prisma';
import { AppError } from '../../utils/AppError';
import type { ExcelColumn, LookupKey, ResourceDef } from './resource';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MAX_IMPORT_ROWS = 5000;

const BRAND = 'FFC46A2B';

const styleHeader = (sheet: ExcelJS.Worksheet) => {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
};

const addHelpSheet = (wb: ExcelJS.Workbook, def: ResourceDef) => {
  const help = wb.addWorksheet('How to fill');
  help.columns = [
    { header: 'Column', key: 'header', width: 24 },
    { header: 'Required', key: 'required', width: 10 },
    { header: 'Example', key: 'example', width: 22 },
    { header: 'Notes', key: 'note', width: 70 },
  ];
  def.excel.forEach((c) =>
    help.addRow({
      header: c.header,
      required: c.required ? 'Yes' : '',
      example: c.example ?? '',
      note: c.note ?? '',
    }),
  );
  help.addRow({});
  help.addRow({
    header: 'Matching',
    note: `Rows are matched on "${def.excel.find((c) => c.field === def.unique[0]?.field)?.header}". A match updates the row; otherwise a new row is created. Nothing is deleted.`,
  });
  styleHeader(help);
};

/** FR-SET-12: an export (rows filled in) or an empty template, with a "How to fill" sheet. */
export const buildWorkbook = async (def: ResourceDef, dtos: unknown[] = []): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Just Baked';
  const sheet = wb.addWorksheet(def.label.slice(0, 31));
  sheet.columns = def.excel.map((c) => ({
    header: c.header,
    key: c.field,
    width: Math.max(14, c.header.length + 4),
  }));
  for (const dto of dtos) {
    sheet.addRow(Object.fromEntries(def.excel.map((c) => [c.field, c.get(dto) ?? ''])));
  }
  styleHeader(sheet);
  addHelpSheet(wb, def);
  return Buffer.from(await wb.xlsx.writeBuffer());
};

const cellText = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v)
      return v.richText
        .map((t) => t.text)
        .join('')
        .trim();
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('text' in v) return String(v.text).trim();
    if ('error' in v) return '';
  }
  return String(v).trim();
};

const normHeader = (h: string) => h.replace(/\*/g, '').trim().toLowerCase();

export interface SheetRow {
  rowNumber: number;
  /** Cell text by column field. */
  cells: Record<string, string>;
}

/** Reads the first worksheet, matching headers to the resource's columns by name. */
export const readSheet = async (buffer: Buffer, def: ResourceDef): Promise<SheetRow[]> => {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw AppError.badRequest('This is not a readable .xlsx file', 'BAD_FILE');
  }
  const sheet = wb.worksheets[0];
  if (!sheet) throw AppError.badRequest('The file has no worksheet', 'BAD_FILE');

  const byHeader = new Map(def.excel.map((c) => [normHeader(c.header), c]));
  const columns = new Map<number, ExcelColumn>();
  sheet.getRow(1).eachCell((cell, col) => {
    const match = byHeader.get(normHeader(cellText(cell.value)));
    if (match) columns.set(col, match);
  });
  const missing = def.excel.filter((c) => c.required && ![...columns.values()].includes(c));
  if (missing.length) {
    throw AppError.badRequest(
      `Missing columns: ${missing.map((c) => c.header).join(', ')}`,
      'MISSING_COLUMNS',
    );
  }

  const rows: SheetRow[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const cells: Record<string, string> = {};
    columns.forEach((col, idx) => (cells[col.field] = cellText(row.getCell(idx).value)));
    if (Object.values(cells).some((v) => v !== '')) rows.push({ rowNumber, cells });
  });
  if (rows.length > MAX_IMPORT_ROWS) {
    throw AppError.badRequest(
      `At most ${MAX_IMPORT_ROWS} rows can be imported at once`,
      'TOO_MANY_ROWS',
    );
  }
  return rows;
};

export type LookupMaps = Partial<Record<LookupKey, Map<string, string>>>;

const mapOf = (rows: Record<string, string>[], idKey = 'id') => {
  const m = new Map<string, string>();
  for (const r of rows) {
    for (const [k, v] of Object.entries(r)) if (k !== idKey && v) m.set(v.toLowerCase(), r[idKey]!);
  }
  return m;
};

/** Name/code/symbol → id maps for the lookups a resource's columns need. */
export const loadLookups = async (c: Db, keys: Set<LookupKey>): Promise<LookupMaps> => {
  const out: LookupMaps = {};
  const loaders: Record<LookupKey, () => Promise<Map<string, string>>> = {
    branch: async () =>
      mapOf(await c.branch.findMany({ select: { id: true, code: true, name: true } })),
    unit: async () =>
      mapOf(await c.unit.findMany({ select: { id: true, symbol: true, name: true } })),
    materialCategory: async () =>
      mapOf(await c.materialCategory.findMany({ select: { id: true, name: true } })),
    itemCategory: async () =>
      mapOf(await c.itemCategory.findMany({ select: { id: true, name: true } })),
    section: async () => mapOf(await c.section.findMany({ select: { id: true, name: true } })),
    material: async () =>
      mapOf(await c.material.findMany({ select: { id: true, code: true, name: true } })),
  };
  for (const k of keys) out[k] = await loaders[k]();
  return out;
};

const TRUE = new Set(['yes', 'y', 'true', '1']);
const FALSE = new Set(['no', 'n', 'false', '0']);

/** Turns a sheet row into raw API input, resolving lookups. Returns problems as messages. */
export const rowToInput = (def: ResourceDef, row: SheetRow, lookups: LookupMaps) => {
  const input: Record<string, unknown> = {};
  const problems: string[] = [];
  for (const col of def.excel) {
    const text = row.cells[col.field];
    if (text === undefined || text === '') continue;
    if (col.kind === 'bool') {
      const t = text.toLowerCase();
      if (TRUE.has(t)) input[col.field] = true;
      else if (FALSE.has(t)) input[col.field] = false;
      else problems.push(`${col.header}: use Yes or No`);
    } else if (col.kind === 'lookup' || col.kind === 'lookupList') {
      const map = lookups[col.lookup!]!;
      const names =
        col.kind === 'lookup'
          ? [text]
          : text
              .split(/[,;]/)
              .map((s) => s.trim())
              .filter(Boolean);
      const ids = names.map((n) => {
        const id = map.get(n.toLowerCase());
        if (!id) problems.push(`${col.header}: "${n}" not found`);
        return id;
      });
      input[col.field] = col.kind === 'lookup' ? ids[0] : ids.filter(Boolean);
    } else {
      input[col.field] = text;
    }
  }
  return { input, problems };
};
