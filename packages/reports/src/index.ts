/**
 * @jb/reports – turns a finished report table into Excel or an A4 PDF (FR-RPT-08, SRS 8.4).
 * No business rules here: the API builds the table and its totals.
 */
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

/** rate = a per-unit price or cost, shown to 4 decimals. */
export type ColumnKind = 'text' | 'qty' | 'money' | 'rate' | 'pct' | 'date' | 'int';

export interface ReportColumn {
  key: string;
  label: string;
  kind?: ColumnKind;
}

export type Cell = string | number | null;

export interface ReportTable {
  title: string;
  companyName: string;
  /** Data URL (PNG or JPEG) or null. SVG logos are left out of the PDF. */
  logo: string | null;
  filters: { label: string; value: string }[];
  printedAt: Date;
  columns: ReportColumn[];
  rows: Record<string, Cell>[];
  totals?: Record<string, Cell>;
}

const numeric = (k?: ColumnKind) =>
  k === 'qty' || k === 'money' || k === 'rate' || k === 'pct' || k === 'int';

/** DD/MM/YYYY HH:mm in Asia/Dhaka (SRS 2.4). */
export const printedLabel = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Dhaka',
  })
    .format(d)
    .replace(',', '');

const toNumber = (v: Cell) => (v === null || v === '' ? null : Number(v));

/** Formats a cell for the PDF: money and quantities with thousands separators. */
export const formatCell = (v: Cell, kind?: ColumnKind): string => {
  if (v === null || v === undefined || v === '') return '';
  if (!numeric(kind)) return String(v);
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  const dp =
    kind === 'money'
      ? 2
      : kind === 'rate'
        ? 4
        : kind === 'pct'
          ? 1
          : kind === 'int'
            ? 0
            : undefined;
  const s = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: dp ?? 0,
    maximumFractionDigits: dp ?? 3,
  }).format(n);
  return kind === 'pct' ? `${s}%` : s;
};

/** FR-RPT-08: an Excel workbook with a header block, the table and a totals row. */
export const toXlsx = async (t: ReportTable): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  wb.creator = t.companyName;
  const ws = wb.addWorksheet(t.title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  ws.addRow([t.companyName]).font = { bold: true, size: 14 };
  ws.addRow([t.title]).font = { bold: true, size: 12 };
  if (t.filters.length) ws.addRow([t.filters.map((f) => `${f.label}: ${f.value}`).join('   ·   ')]);
  ws.addRow([`Printed ${printedLabel(t.printedAt)}`]).font = {
    italic: true,
    color: { argb: 'FF64748B' },
  };
  ws.addRow([]);
  const header = ws.addRow(
    t.columns.map((c) => (c.kind === 'money' || c.kind === 'rate' ? `${c.label} (৳)` : c.label)),
  );
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
  });
  for (const r of t.rows)
    ws.addRow(
      t.columns.map((c) => (numeric(c.kind) ? toNumber(r[c.key] ?? null) : (r[c.key] ?? ''))),
    );
  if (t.totals) {
    const totals = t.totals;
    const row = ws.addRow(
      t.columns.map((c) =>
        numeric(c.kind) ? toNumber(totals[c.key] ?? null) : (totals[c.key] ?? ''),
      ),
    );
    row.font = { bold: true };
    row.eachCell((cell) => {
      cell.border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } };
    });
  }
  t.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(10, Math.min(40, c.label.length + 4));
    if (c.kind === 'money') col.numFmt = '#,##0.00';
    if (c.kind === 'rate') col.numFmt = '#,##0.0000';
    if (c.kind === 'qty') col.numFmt = '#,##0.###';
    if (c.kind === 'pct') col.numFmt = '0.0"%"';
    if (c.kind === 'int') col.numFmt = '#,##0';
  });
  ws.views = [{ state: 'frozen', ySplit: header.number }];
  return Buffer.from(await wb.xlsx.writeBuffer());
};

/**
 * FR-RPT-08 / SRS 8.4: an A4 PDF (landscape when the table is wide) with company name and logo,
 * title, filters, the table with repeated headers, and "Printed … · Page x of y" on every page.
 * Built-in PDF fonts have no ৳ glyph, so money headers say BDT.
 */
export const toPdf = (t: ReportTable): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const landscape = t.columns.length > 6;
    const doc = new PDFDocument({
      size: 'A4',
      layout: landscape ? 'landscape' : 'portrait',
      margin: 36,
      bufferPages: true,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const bottom = doc.page.height - doc.page.margins.bottom - 18;

    let x = left;
    if (t.logo && /^data:image\/(png|jpeg);base64,/.test(t.logo)) {
      try {
        doc.image(Buffer.from(t.logo.split(',')[1]!, 'base64'), left, 30, { fit: [48, 48] });
        x = left + 58;
      } catch {
        // An unreadable logo must not stop the report.
      }
    }
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#0f172a').text(t.companyName, x, 34);
    doc.fontSize(12).text(t.title, x, doc.y + 2);
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569');
    if (t.filters.length)
      doc.text(t.filters.map((f) => `${f.label}: ${f.value}`).join('    '), x, doc.y + 3, {
        width: width - (x - left),
      });
    doc.moveDown(0.8);

    // Column widths: text columns take more room than numbers.
    const weights = t.columns.map((c) => (numeric(c.kind) ? 1 : c.kind === 'date' ? 1.1 : 1.8));
    const sum = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / sum) * width);
    const fontSize = t.columns.length > 10 ? 7 : 8;

    const drawRow = (
      cells: string[],
      opts: { bold?: boolean; fill?: string },
      isHeader = false,
    ) => {
      doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
      const heights = cells.map((c, i) => doc.heightOfString(c, { width: widths[i]! - 6 }));
      const h = Math.max(...heights, fontSize) + 6;
      if (!isHeader && doc.y + h > bottom) {
        doc.addPage();
        doc.y = doc.page.margins.top;
        drawHeader();
        doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
      }
      const y = doc.y;
      if (opts.fill) doc.rect(left, y, width, h).fill(opts.fill);
      let cx = left;
      cells.forEach((c, i) => {
        const col = t.columns[i]!;
        doc.fillColor('#0f172a').text(c, cx + 3, y + 3, {
          width: widths[i]! - 6,
          align: numeric(col.kind) ? 'right' : 'left',
        });
        cx += widths[i]!;
      });
      doc
        .moveTo(left, y + h)
        .lineTo(left + width, y + h)
        .lineWidth(0.3)
        .strokeColor('#e2e8f0')
        .stroke();
      doc.x = left;
      doc.y = y + h;
    };
    const drawHeader = () =>
      drawRow(
        t.columns.map((c) =>
          c.kind === 'money' || c.kind === 'rate' ? `${c.label} (BDT)` : c.label,
        ),
        { bold: true, fill: '#f1f5f9' },
        true,
      );

    drawHeader();
    if (t.rows.length === 0)
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#64748b')
        .text('No data for these filters.', left, doc.y + 8);
    for (const r of t.rows)
      drawRow(
        t.columns.map((c) => formatCell(r[c.key] ?? null, c.kind)),
        {},
      );
    if (t.totals) {
      const totals = t.totals;
      drawRow(
        t.columns.map((c) => formatCell(totals[c.key] ?? null, c.kind)),
        { bold: true, fill: '#f8fafc' },
      );
    }

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748b');
      doc.text(
        `${t.companyName} · ${t.title} · Printed ${printedLabel(t.printedAt)} · Page ${i + 1} of ${range.count}`,
        left,
        doc.page.height - doc.page.margins.bottom - 10,
        { width, align: 'center', lineBreak: false },
      );
    }
    doc.end();
  });
