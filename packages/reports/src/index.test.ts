import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { formatCell, toPdf, toXlsx, type ReportTable } from './index';

const table: ReportTable = {
  title: 'Stock value',
  companyName: 'Just Baked',
  logo: null,
  filters: [{ label: 'Date', value: '01/12/2026 – 02/12/2026' }],
  printedAt: new Date('2026-12-02T06:00:00Z'),
  columns: [
    { key: 'name', label: 'Material' },
    { key: 'qty', label: 'Quantity', kind: 'qty' },
    { key: 'value', label: 'Value', kind: 'money' },
  ],
  rows: Array.from({ length: 120 }, (_, i) => ({
    name: `Material ${i + 1}`,
    qty: '12.5',
    value: '1305.00',
  })),
  totals: { name: 'Total', qty: null, value: '156600.00' },
};

describe('report files (FR-RPT-08, SRS 8.4)', () => {
  it('formats money, quantities and percents', () => {
    expect(formatCell('1305', 'money')).toBe('1,305.00');
    expect(formatCell('12.500', 'qty')).toBe('12.5');
    expect(formatCell('32.68', 'pct')).toBe('32.7%');
    expect(formatCell(null, 'money')).toBe('');
  });

  it('writes an Excel sheet with the header block, typed numbers and totals', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await toXlsx(table)) as unknown as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.getCell('A1').value).toBe('Just Baked');
    expect(ws.getCell('A2').value).toBe('Stock value');
    expect(ws.getCell('C6').value).toBe('Value (৳)');
    expect(ws.getCell('C7').value).toBe(1305);
    expect(ws.getColumn(3).numFmt).toBe('#,##0.00');
    expect(ws.getCell(`C${6 + 120 + 1}`).value).toBe(156600);
  });

  it('writes a multi-page A4 PDF', async () => {
    const pdf = await toPdf(table);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThan(1);
  });
});
