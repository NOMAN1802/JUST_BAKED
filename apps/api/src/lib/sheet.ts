import ExcelJS from 'exceljs';
import { AppError } from '../utils/AppError';

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes, CRLF. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
};

const pad = (n: number) => String(n).padStart(2, '0');

/** A cell as the text a person would type: dates as DD/MM/YYYY, times as HH:MM. */
const cellText = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) {
    const timeOnly = v.getUTCFullYear() === 1899;
    return timeOnly
      ? `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`
      : `${pad(v.getUTCDate())}/${pad(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
  }
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('text' in v) return String(v.text);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
  }
  return String(v);
};

/** FR-SAL-02: reads a .csv or .xlsx file (base64) into a header row and data rows. */
export const readSheet = async (
  fileName: string,
  base64: string,
): Promise<{ headers: string[]; rows: string[][] }> => {
  const buf = Buffer.from(base64, 'base64');
  let table: string[][];
  if (/\.xlsx$/i.test(fileName)) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
    } catch {
      throw AppError.badRequest('This is not a readable Excel (.xlsx) file', 'BAD_FILE');
    }
    const ws = wb.worksheets[0];
    if (!ws) throw AppError.badRequest('The Excel file has no sheet', 'BAD_FILE');
    table = [];
    ws.eachRow({ includeEmpty: false }, (r) => {
      const cells: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) cells.push(cellText(r.getCell(c).value).trim());
      table.push(cells);
    });
  } else if (/\.csv$/i.test(fileName)) {
    table = parseCsv(buf.toString('utf8'));
  } else {
    throw AppError.badRequest('Upload a .csv or .xlsx file', 'BAD_FILE');
  }
  if (table.length === 0) throw AppError.badRequest('The file is empty', 'BAD_FILE');
  const [headers, ...rows] = table;
  return { headers: headers!.map((h) => h.trim()), rows };
};
