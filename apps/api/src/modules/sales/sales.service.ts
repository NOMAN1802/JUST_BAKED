import {
  itemMappingSchema,
  manualSalesSchema,
  SALE_FIELDS,
  SALE_FIELD_REQUIRED,
  salesFileSchema,
  salesRunListQuerySchema,
  type ColumnMap,
  type ColumnMappingDto,
  type ImportRunStatus,
  type ItemMappingDto,
  type ItemMappingInput,
  type ManualSalesInput,
  type SaleField,
  type SaleSource,
  type SalesFileInput,
  type SalesLineDto,
  type SalesPreviewDto,
  type SalesPreviewRow,
  type SalesRunDetailDto,
  type SalesRunDto,
  type SalesRunListQuery,
  type SalesSyncStatusDto,
  type UnmappedItemDto,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import {
  D,
  dec,
  itemMappingKey,
  parseSaleRow,
  saleDedupKey,
  type Dec,
  type ParsedSaleRow,
  type RawSaleRow,
} from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { isoDate, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { resolveKitchen, resolveStore } from '../../lib/org';
import { peopleById, personOf } from '../../lib/people';
import { db, type Db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import { readSheet } from '../../lib/sheet';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { notifyRoles } from '../notifications/notify';
import { foodItemRef } from '../recipes/recipes.service';
import { consumeFinished, receiveFinished } from '../stock/finished.service';
import { getSalesAdapter, type ExternalSaleLine } from './sales.adapter';

const LONG = { timeout: 300_000, maxWait: 20_000 };
type People = Map<string, { id: string; name: string }>;

// ───────────────────────── reading files (FR-SAL-02, SRS 8.2) ─────────────────────────

/** Header for each field: the column map given, else the SRS 8.2 column name (any case). */
const resolveColumns = (headers: string[], map: ColumnMap | undefined) => {
  const lower = headers.map((h) => h.toLowerCase());
  return Object.fromEntries(
    SALE_FIELDS.map((f) => {
      const idx = lower.indexOf((map?.[f] ?? f).toLowerCase());
      return [f, idx >= 0 ? headers[idx]! : null];
    }),
  ) as Record<SaleField, string | null>;
};

interface ReadRow {
  rowNo: number;
  values: Record<string, string>;
  parsed: ParsedSaleRow | null;
  errors: string[];
}

const readFile = async (input: ReturnType<typeof salesFileSchema.parse>) => {
  const { headers, rows } = await readSheet(input.fileName, input.content);
  const columns = resolveColumns(headers, input.columnMap);
  const missing: string[] = SALE_FIELD_REQUIRED.filter((f) => !columns[f]);
  if (!columns.item_code && !columns.item_name) missing.push('item_code or item_name');
  const read: ReadRow[] = rows.map((cells, i) => {
    const values = Object.fromEntries(headers.map((h, c) => [h, cells[c] ?? '']));
    const raw: RawSaleRow = Object.fromEntries(
      SALE_FIELDS.map((f) => [f, columns[f] ? (values[columns[f]!] ?? '') : '']),
    );
    const r = parseSaleRow(raw);
    return { rowNo: i + 2, values, parsed: r.ok ? r.line : null, errors: r.ok ? [] : r.errors };
  });
  return { headers, columns, read, missing };
};

const assertColumns = (missing: string[]) => {
  if (missing.length)
    throw AppError.badRequest(
      `The file has no column for ${missing.join(', ')}. Match the columns to the fields and try again.`,
      'MISSING_COLUMNS',
    );
};

/** FR-SAL-05: a CSV line with receipt and line number is keyed like an API sale line. */
const csvKey = (l: ParsedSaleRow) =>
  saleDedupKey({
    source: 'csv',
    externalSaleId: l.lineNo !== null ? l.receiptNo : null,
    lineNo: l.lineNo,
    saleDate: l.saleDate,
    itemCode: l.itemCode,
    itemName: l.itemName,
    qty: l.qty,
    netAmount: l.netAmount,
    receiptNo: l.receiptNo,
  });

/** FR-SAL-04: mapping key → food item, from the mapping table or an exact food item code. */
const resolveItems = async (c: Db, keys: string[]) => {
  const unique = [...new Set(keys)];
  const codes = unique.filter((k) => k.startsWith('CODE:')).map((k) => k.slice(5));
  const [mappings, byCode] = await Promise.all([
    c.itemMapping.findMany({ where: { key: { in: unique } }, include: { foodItem: true } }),
    codes.length
      ? c.foodItem.findMany({
          where: {
            OR: codes.map((code) => ({ code: { equals: code, mode: 'insensitive' as const } })),
          },
        })
      : Promise.resolve([]),
  ]);
  const found = new Map<string, { id: string; code: string; name: string }>();
  for (const k of unique) {
    const m = mappings.find((x) => x.key === k);
    if (m) found.set(k, m.foodItem);
    else if (k.startsWith('CODE:')) {
      const f = byCode.find((x) => x.code.toUpperCase() === k.slice(5));
      if (f) found.set(k, f);
    }
  }
  return found;
};

/** FR-SAL-02: what an import would do, row by row, without saving anything. */
export const previewFile = async (raw: SalesFileInput): Promise<SalesPreviewDto> => {
  const input = salesFileSchema.parse(raw);
  const { headers, columns, read, missing } = await readFile(input);
  if (missing.length)
    return {
      fileName: input.fileName,
      headers,
      columnMap: columns,
      missingColumns: missing,
      counts: { total: read.length, new: 0, needs_mapping: 0, duplicate: 0, invalid: 0 },
      rows: [],
    };
  const valid = read.filter((r) => r.parsed);
  const keys = valid.map((r) => csvKey(r.parsed!));
  const existing = new Set(
    (
      await db().salesLine.findMany({
        where: { dedupKey: { in: keys } },
        select: { dedupKey: true },
      })
    ).map((x) => x.dedupKey),
  );
  const items = await resolveItems(
    db(),
    valid.map((r) => itemMappingKey(r.parsed!.itemCode, r.parsed!.itemName)),
  );
  const seen = new Set<string>();
  const rows: SalesPreviewRow[] = read.map((r) => {
    const p = r.parsed;
    if (!p)
      return {
        rowNo: r.rowNo,
        status: 'invalid',
        errors: r.errors,
        saleDate: null,
        receiptNo: null,
        itemCode: null,
        itemName: null,
        qty: null,
        netAmount: null,
        foodItem: null,
      };
    const key = csvKey(p);
    const dup = existing.has(key) || seen.has(key);
    seen.add(key);
    const item = items.get(itemMappingKey(p.itemCode, p.itemName)) ?? null;
    return {
      rowNo: r.rowNo,
      status: dup ? 'duplicate' : item ? 'new' : 'needs_mapping',
      errors: [],
      saleDate: p.saleDate,
      receiptNo: p.receiptNo,
      itemCode: p.itemCode,
      itemName: p.itemName,
      qty: p.qty,
      netAmount: p.netAmount,
      foodItem: item ? { id: item.id, code: item.code, name: item.name } : null,
    };
  });
  const count = (s: SalesPreviewRow['status']) => rows.filter((r) => r.status === s).length;
  const order = { invalid: 0, needs_mapping: 1, duplicate: 2, new: 3 } as const;
  return {
    fileName: input.fileName,
    headers,
    columnMap: columns,
    missingColumns: [],
    counts: {
      total: rows.length,
      new: count('new'),
      needs_mapping: count('needs_mapping'),
      duplicate: count('duplicate'),
      invalid: count('invalid'),
    },
    rows: [...rows]
      .sort((a, b) => order[a.status] - order[b.status] || a.rowNo - b.rowNo)
      .slice(0, 500),
  };
};

// ───────────────────────── posting to finished stock (FR-SAL-07/08) ─────────────────────────

/** The latest finished-lot cost of an item: prices a shortage or a return. */
const latestCost = async (tx: Db, foodItemId: string): Promise<Dec> => {
  const lot = await tx.finishedLot.findFirst({
    where: { foodItemId },
    orderBy: [{ producedDate: 'desc' }, { createdAt: 'desc' }],
  });
  return lot ? dec(lot.unitCost.toFixed()) : new D(0);
};

interface PostableLine {
  id: string;
  foodItemId: string;
  qty: string;
  saleDate: Date;
  storeId: string;
  branchId: string;
  kitchenId: string | null;
  receiptNo: string | null;
}

/**
 * FR-SAL-07/08, BR-09: a sale takes finished stock FIFO and records COGS at that cost. A shortage
 * is imported and flagged, priced at the latest cost; stock never goes below zero. A return puts
 * the quantity back as a new lot at the latest cost. Returns true when a shortage was flagged.
 */
const postLine = async (tx: Db, line: PostableLine, ref: string, userId: string | null) => {
  const qty = dec(line.qty);
  const m = {
    foodItemId: line.foodItemId,
    storeId: line.storeId,
    branchId: line.branchId,
    txnType: 'sale' as const,
    txnId: line.id,
    txnRef: line.receiptNo ? `${ref} · ${line.receiptNo}` : ref,
    txnDate: line.saleDate,
    userId,
  };
  let cogs: Dec;
  let shortage = new D(0);
  if (qty.gt(0)) {
    const taken = await consumeFinished(tx, { ...m, qty: qty.toFixed(), allowShortage: true });
    shortage = taken.shortageQty;
    cogs = shortage.gt(0)
      ? taken.totalCost.plus(shortage.times(await latestCost(tx, line.foodItemId)))
      : taken.totalCost;
  } else {
    const cost = await latestCost(tx, line.foodItemId);
    await receiveFinished(tx, {
      ...m,
      qty: qty.abs().toFixed(),
      unitCost: cost,
      kitchenId: line.kitchenId,
      productionId: null,
      source: 'return',
    });
    cogs = qty.times(cost);
  }
  await tx.salesLine.update({
    where: { id: line.id },
    data: {
      status: 'posted',
      postedAt: new Date(),
      cogs: cogs.toFixed(2),
      shortageQty: shortage.gt(0) ? shortage.toFixed(3) : null,
    },
  });
  return shortage.gt(0);
};

interface NewLine {
  dedupKey: string;
  source: SaleSource;
  externalSaleId: string | null;
  lineNo: number | null;
  receiptNo: string | null;
  saleDate: string;
  saleTime: string | null;
  outlet: string | null;
  itemCode: string | null;
  itemName: string | null;
  foodItemId?: string;
  qty: string;
  unitPrice: string | null;
  discount: string;
  netAmount: string;
}

/**
 * Saves a run's lines: duplicates are skipped (FR-SAL-05), mapped lines are posted, unmapped ones
 * wait in the mapping queue (FR-SAL-04).
 */
const saveLines = async (
  tx: Db,
  run: { id: string; number: string },
  lines: NewLine[],
  auth: AuthContext | null,
) => {
  const who =
    auth ??
    ({ branchId: null, kitchenId: null, restrictToOwnKitchen: false } as unknown as AuthContext);
  const store = await resolveStore(tx, who);
  const kitchen = await resolveKitchen(
    tx,
    who,
    who.restrictToOwnKitchen ? who.kitchenId : null,
    store.branchId,
  );
  const existing = new Set(
    (
      await tx.salesLine.findMany({
        where: { dedupKey: { in: lines.map((l) => l.dedupKey) } },
        select: { dedupKey: true },
      })
    ).map((x) => x.dedupKey),
  );
  const fresh: NewLine[] = [];
  let skipped = 0;
  for (const l of lines) {
    if (existing.has(l.dedupKey)) skipped++;
    else {
      existing.add(l.dedupKey);
      fresh.push(l);
    }
  }
  const items = await resolveItems(
    tx,
    fresh.filter((l) => !l.foodItemId).map((l) => itemMappingKey(l.itemCode, l.itemName)),
  );
  let imported = 0;
  let pending = 0;
  let shortages = 0;
  for (const l of fresh) {
    const mappingKey = itemMappingKey(l.itemCode, l.itemName);
    const foodItemId = l.foodItemId ?? items.get(mappingKey)?.id ?? null;
    const created = await tx.salesLine.create({
      data: {
        runId: run.id,
        dedupKey: l.dedupKey,
        source: l.source,
        externalSaleId: l.externalSaleId,
        lineNo: l.lineNo,
        receiptNo: l.receiptNo,
        saleDate: toDate(l.saleDate),
        saleTime: l.saleTime,
        branchId: store.branchId,
        storeId: store.id,
        kitchenId: kitchen.id,
        outlet: l.outlet,
        itemCode: l.itemCode,
        itemName: l.itemName,
        mappingKey,
        foodItemId,
        qty: l.qty,
        unitPrice: l.unitPrice,
        discount: l.discount,
        netAmount: l.netAmount,
        status: 'pending_mapping',
      },
    });
    if (!foodItemId) {
      pending++;
      continue;
    }
    imported++;
    if (
      await postLine(tx, { ...created, foodItemId, qty: l.qty }, run.number, auth?.userId ?? null)
    )
      shortages++;
  }
  return { skipped, imported, pending, shortages };
};

interface RunCounts {
  linesRead: number;
  skipped: number;
  imported: number;
  pending: number;
  shortages: number;
  failed: number;
}

const finishRun = async (
  tx: Db,
  runId: string,
  counts: RunCounts,
  errorRows: unknown[],
  extra: Prisma.SalesImportRunUpdateInput = {},
) => {
  const status: ImportRunStatus = counts.failed ? 'completed_with_errors' : 'completed';
  const run = await tx.salesImportRun.update({
    where: { id: runId },
    data: {
      status,
      finishedAt: new Date(),
      linesRead: counts.linesRead,
      imported: counts.imported,
      skipped: counts.skipped,
      failed: counts.failed,
      pendingMapping: counts.pending,
      shortages: counts.shortages,
      ...(errorRows.length ? { errorRows: errorRows as Prisma.InputJsonValue } : {}),
      ...extra,
    },
  });
  if (counts.pending)
    await notifyRoles(tx, 'unmapped_items', {
      title: `${counts.pending} sale line${counts.pending === 1 ? '' : 's'} need item mapping`,
      body: `${run.number}: map them to food items to import them.`,
      link: '/sales/mapping',
      entity: 'sales_import_run',
      entityId: runId,
    });
  return run;
};

const newRun = async (
  tx: Db,
  source: SaleSource,
  userId: string | null,
  fileName: string | null = null,
) =>
  tx.salesImportRun.create({
    data: {
      number: await nextNumber(tx, 'sales_run', 'SIR-'),
      source,
      fileName,
      createdById: userId,
    },
  });

/** FR-SAL-02/05/09: imports the valid rows of a file; invalid rows are kept for download. */
export const importFile = async (raw: SalesFileInput, auth: AuthContext, meta: AuditMeta) => {
  const input = salesFileSchema.parse(raw);
  const { read, missing } = await readFile(input);
  assertColumns(missing);
  const id = await db().$transaction(async (tx) => {
    if (input.saveMapAs && input.columnMap)
      await tx.columnMapping.upsert({
        where: { name: input.saveMapAs },
        update: { columnMap: input.columnMap },
        create: { name: input.saveMapAs, columnMap: input.columnMap },
      });
    const run = await newRun(tx, 'csv', auth.userId, input.fileName);
    const lines: NewLine[] = read
      .filter((r) => r.parsed)
      .map(({ parsed }) => {
        const p = parsed!;
        return {
          dedupKey: csvKey(p),
          source: 'csv' as const,
          externalSaleId: p.lineNo !== null ? p.receiptNo : null,
          lineNo: p.lineNo,
          receiptNo: p.receiptNo,
          saleDate: p.saleDate,
          saleTime: p.saleTime,
          outlet: p.outlet,
          itemCode: p.itemCode,
          itemName: p.itemName,
          qty: p.qty,
          unitPrice: p.unitPrice,
          discount: p.discount,
          netAmount: p.netAmount,
        };
      });
    const counts = await saveLines(tx, run, lines, auth);
    const errorRows = read
      .filter((r) => !r.parsed)
      .map((r) => ({ rowNo: r.rowNo, errors: r.errors, values: r.values }));
    await finishRun(
      tx,
      run.id,
      { ...counts, linesRead: read.length, failed: errorRows.length },
      errorRows,
    );
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'sales_import_run',
      entityId: run.id,
      newValue: { file: input.fileName, rows: read.length, ...counts, failed: errorRows.length },
    });
    return run.id;
  }, LONG);
  return getRun(id);
};

/** FR-SAL-03: sales typed in per day and item. */
export const enterManualSales = async (
  raw: ManualSalesInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const input = manualSalesSchema.parse(raw);
  const id = await db().$transaction(async (tx) => {
    const items = await tx.foodItem.findMany({
      where: { id: { in: input.lines.map((l) => l.foodItemId) } },
    });
    const run = await newRun(tx, 'manual', auth.userId);
    const lines: NewLine[] = input.lines.map((l, i) => {
      const item = items.find((x) => x.id === l.foodItemId);
      if (!item)
        throw AppError.badRequest(`Line ${i + 1}: food item not found`, 'INVALID_REFERENCE');
      const qty = dec(l.qty);
      return {
        dedupKey: `manual|${run.id}|${i + 1}`,
        source: 'manual' as const,
        externalSaleId: null,
        lineNo: i + 1,
        receiptNo: input.note ?? null,
        saleDate: input.date,
        saleTime: null,
        outlet: null,
        itemCode: item.code,
        itemName: item.name,
        foodItemId: item.id,
        qty: qty.toFixed(),
        unitPrice: dec(l.netAmount).dividedBy(qty).toDecimalPlaces(2).toFixed(2),
        discount: '0',
        netAmount: l.netAmount,
      };
    });
    const counts = await saveLines(tx, run, lines, auth);
    await finishRun(tx, run.id, { ...counts, linesRead: lines.length, failed: 0 }, []);
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'sales_import_run',
      entityId: run.id,
      newValue: { manual: input },
    });
    return run.id;
  }, LONG);
  return getRun(id);
};

// ───────────────────────── runs (FR-SAL-09) ─────────────────────────

type RunRow = Prisma.SalesImportRunGetPayload<object>;

const runDto = (r: RunRow, people: People): SalesRunDto => ({
  id: r.id,
  number: r.number,
  source: r.source as SaleSource,
  status: r.status as ImportRunStatus,
  fileName: r.fileName,
  startedAt: r.startedAt.toISOString(),
  finishedAt: r.finishedAt?.toISOString() ?? null,
  createdBy: personOf(people, r.createdById),
  linesRead: r.linesRead,
  imported: r.imported,
  skipped: r.skipped,
  failed: r.failed,
  pendingMapping: r.pendingMapping,
  shortages: r.shortages,
  message: r.message,
});

export const listRuns = async (raw: SalesRunListQuery) => {
  const q = salesRunListQuerySchema.parse(raw);
  const where: Prisma.SalesImportRunWhereInput = {
    ...(q.source ? { source: q.source } : {}),
    ...(q.search
      ? {
          OR: [
            { number: { contains: q.search, mode: 'insensitive' } },
            { fileName: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db().salesImportRun.findMany({
      where,
      orderBy: { startedAt: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().salesImportRun.count({ where }),
  ]);
  const people = await peopleById(
    db(),
    rows.map((r) => r.createdById),
  );
  return { data: rows.map((r) => runDto(r, people)), meta: pageMeta(q.page, q.limit, total) };
};

type LineRow = Prisma.SalesLineGetPayload<{ include: { foodItem: { include: { unit: true } } } }>;

const lineDto = (l: LineRow): SalesLineDto => ({
  id: l.id,
  saleDate: isoDate(l.saleDate),
  saleTime: l.saleTime,
  receiptNo: l.receiptNo,
  lineNo: l.lineNo,
  itemCode: l.itemCode,
  itemName: l.itemName,
  foodItem: l.foodItem
    ? {
        id: l.foodItem.id,
        code: l.foodItem.code,
        name: l.foodItem.name,
        unit: l.foodItem.unit.symbol,
      }
    : null,
  qty: l.qty.toFixed(),
  unitPrice: l.unitPrice?.toFixed(2) ?? null,
  discount: l.discount.toFixed(2),
  netAmount: l.netAmount.toFixed(2),
  status: l.status as SalesLineDto['status'],
  cogs: l.cogs?.toFixed(2) ?? null,
  shortageQty: l.shortageQty?.toFixed() ?? null,
  source: l.source as SaleSource,
});

export const getRun = async (id: string): Promise<SalesRunDetailDto> => {
  const r = await db().salesImportRun.findUnique({
    where: { id },
    include: {
      lines: {
        include: { foodItem: { include: { unit: true } } },
        orderBy: [{ saleDate: 'asc' }, { createdAt: 'asc' }],
        take: 1000,
      },
    },
  });
  if (!r) throw AppError.notFound('Import run');
  const people = await peopleById(db(), [r.createdById]);
  return {
    ...runDto(r, people),
    errorRows: (r.errorRows as SalesRunDetailDto['errorRows'] | null) ?? [],
    lines: r.lines.map(lineDto),
  };
};

/** FR-SAL-09: the rows that could not be read, as CSV, to fix and import again. */
export const errorRowsCsv = async (id: string) => {
  const run = await getRun(id);
  const headers = [...new Set(run.errorRows.flatMap((r) => Object.keys(r.values)))];
  const q = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [
    [...headers, 'errors'].map(q).join(','),
    ...run.errorRows.map((r) =>
      [...headers.map((h) => r.values[h] ?? ''), r.errors.join('; ')].map(q).join(','),
    ),
  ].join('\r\n');
};

// ───────────────────────── mapping (FR-SAL-04) ─────────────────────────

export const unmappedItems = async (): Promise<UnmappedItemDto[]> => {
  const groups = await db().salesLine.groupBy({
    by: ['mappingKey'],
    where: { status: 'pending_mapping' },
    _count: true,
    _sum: { qty: true, netAmount: true },
    _min: { itemCode: true, itemName: true, saleDate: true },
  });
  return groups
    .map((g) => ({
      externalCode: g._min.itemCode,
      externalName: g._min.itemName,
      lines: g._count,
      qty: (g._sum.qty ?? 0).toString(),
      netAmount: g._sum.netAmount ? g._sum.netAmount.toFixed(2) : '0.00',
      firstSeen: g._min.saleDate ? isoDate(g._min.saleDate) : '',
    }))
    .sort((a, b) => b.lines - a.lines);
};

export const listMappings = async (): Promise<ItemMappingDto[]> => {
  const rows = await db().itemMapping.findMany({
    include: { foodItem: { include: { section: true, unit: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const people = await peopleById(
    db(),
    rows.map((r) => r.createdById),
  );
  return rows.map((r) => ({
    id: r.id,
    externalCode: r.externalCode,
    externalName: r.externalName,
    foodItem: foodItemRef(r.foodItem),
    createdBy: personOf(people, r.createdById),
    createdAt: r.createdAt.toISOString(),
  }));
};

/** FR-SAL-04 / AT-10: saves the mapping and imports every line waiting for it. */
export const createMapping = async (raw: ItemMappingInput, auth: AuthContext, meta: AuditMeta) => {
  const input = itemMappingSchema.parse(raw);
  const key = itemMappingKey(input.externalCode, input.externalName);
  return db().$transaction(async (tx) => {
    const item = await tx.foodItem.findUnique({ where: { id: input.foodItemId } });
    if (!item || !item.active)
      throw AppError.badRequest('Pick an active food item', 'INVALID_REFERENCE');
    if (await tx.itemMapping.findUnique({ where: { key } }))
      throw AppError.conflict('This external item is already mapped', 'ALREADY_MAPPED');
    const mapping = await tx.itemMapping.create({
      data: {
        key,
        externalCode: input.externalCode ?? null,
        externalName: input.externalName ?? null,
        foodItemId: item.id,
        createdById: auth.userId,
      },
    });
    const waiting = await tx.salesLine.findMany({
      where: { status: 'pending_mapping', mappingKey: key },
      include: { run: true },
      orderBy: [{ saleDate: 'asc' }, { createdAt: 'asc' }],
    });
    const perRun = new Map<string, { imported: number; shortages: number }>();
    for (const l of waiting) {
      await tx.salesLine.update({ where: { id: l.id }, data: { foodItemId: item.id } });
      const short = await postLine(
        tx,
        { ...l, foodItemId: item.id, qty: l.qty.toFixed() },
        l.run.number,
        auth.userId,
      );
      const c = perRun.get(l.runId) ?? { imported: 0, shortages: 0 };
      c.imported++;
      if (short) c.shortages++;
      perRun.set(l.runId, c);
    }
    for (const [runId, c] of perRun)
      await tx.salesImportRun.update({
        where: { id: runId },
        data: {
          imported: { increment: c.imported },
          pendingMapping: { decrement: c.imported },
          shortages: { increment: c.shortages },
        },
      });
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'item_mapping',
      entityId: mapping.id,
      newValue: { key, foodItem: item.code, linesImported: waiting.length },
    });
    return { mappingId: mapping.id, imported: waiting.length };
  }, LONG);
};

export const listColumnMappings = async (): Promise<ColumnMappingDto[]> =>
  (await db().columnMapping.findMany({ orderBy: { name: 'asc' } })).map((m) => ({
    id: m.id,
    name: m.name,
    columnMap: m.columnMap as ColumnMap,
    updatedAt: m.updatedAt.toISOString(),
  }));

// ───────────────────────── API sync (FR-SAL-01, SRS 8.1) ─────────────────────────

const OVERLAP_MS = 15 * 60 * 1000;
/** Retries and back-off; tests shorten the back-off. */
export const syncSettings = { retries: 3, backoffMs: 1000 };

const lastSync = async () =>
  (
    await db().salesImportRun.findFirst({
      where: {
        source: 'api',
        status: { in: ['completed', 'completed_with_errors'] },
        syncedUntil: { not: null },
      },
      orderBy: { syncedUntil: 'desc' },
    })
  )?.syncedUntil ?? null;

export const syncStatus = async (): Promise<SalesSyncStatusDto> => {
  const adapter = getSalesAdapter();
  const last = await lastSync();
  return {
    adapter: adapter?.name ?? 'Not connected',
    connected: !!adapter,
    lastSyncAt: last?.toISOString() ?? null,
    intervalMinutes: Number(await getSetting('sales.syncMinutes')),
  };
};

/** An external line as stored: cancellations and returns become negative lines (FR-SAL-08). */
const toNewLine = (s: ExternalSaleLine): NewLine => {
  const negative = s.status !== 'completed';
  const signed = (v: string) => (negative ? dec(v).abs().negated() : dec(v));
  const local = new Date(new Date(s.saleAt).getTime() + 6 * 3600 * 1000).toISOString();
  const externalSaleId = negative ? `${s.saleId}#${s.status}` : s.saleId;
  const saleDate = local.slice(0, 10);
  return {
    dedupKey: saleDedupKey({
      source: 'api',
      externalSaleId,
      lineNo: s.lineNo,
      saleDate,
      qty: s.qty,
      netAmount: s.netAmount,
    }),
    source: 'api',
    externalSaleId,
    lineNo: s.lineNo,
    receiptNo: s.saleId,
    saleDate,
    saleTime: local.slice(11, 16),
    outlet: s.outlet,
    itemCode: s.itemCode,
    itemName: s.itemName,
    qty: signed(s.qty).toDecimalPlaces(3).toFixed(),
    unitPrice: s.unitPrice,
    discount: s.discount ?? '0',
    netAmount: signed(s.netAmount).toDecimalPlaces(2).toFixed(),
  };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * FR-SAL-01 / SRS 8.1: pulls sales changed since the last successful sync, re-reading the 15
 * minutes before it (duplicates are skipped). Retries 3 times with back-off; on failure the run is
 * marked failed and an alert is raised. With `onlyIfDue` it does nothing until the set interval
 * has passed since the last run.
 */
export const syncSales = async (auth: AuthContext | null, meta: AuditMeta, onlyIfDue = false) => {
  const adapter = getSalesAdapter();
  if (!adapter)
    throw AppError.badRequest('No sales app connection is set up yet', 'NO_SALES_CONNECTION');
  if (onlyIfDue) {
    const latest = await db().salesImportRun.findFirst({
      where: { source: 'api' },
      orderBy: { startedAt: 'desc' },
    });
    const minutes = Number(await getSetting('sales.syncMinutes'));
    if (latest && Date.now() - latest.startedAt.getTime() < minutes * 60_000) return null;
  }
  const last = await lastSync();
  const since = last
    ? new Date(last.getTime() - OVERLAP_MS)
    : new Date(Date.now() - 7 * 86_400_000);
  const until = new Date();
  const run = await db().$transaction((tx) => newRun(tx, 'api', auth?.userId ?? null));

  let fetched: ExternalSaleLine[] | null = null;
  let error = '';
  for (let attempt = 0; attempt <= syncSettings.retries && !fetched; attempt++) {
    try {
      fetched = await adapter.fetchSince(since);
    } catch (e) {
      error = (e as Error).message;
      if (attempt < syncSettings.retries) await sleep(syncSettings.backoffMs * 2 ** attempt);
    }
  }
  if (!fetched) {
    await db().$transaction(async (tx) => {
      await tx.salesImportRun.update({
        where: { id: run.id },
        data: {
          status: 'failed',
          finishedAt: new Date(),
          message: `The sales app did not answer after ${syncSettings.retries + 1} tries: ${error}`,
        },
      });
      await notifyRoles(tx, 'import_failed', {
        title: `Sales sync ${run.number} failed`,
        body: error,
        link: `/sales/runs/${run.id}`,
        entity: 'sales_import_run',
        entityId: run.id,
      });
      await writeAudit(tx, meta, {
        action: 'create',
        entity: 'sales_import_run',
        entityId: run.id,
        newValue: { source: 'api', failed: error },
      });
    });
    return getRun(run.id);
  }
  const lines = fetched.map(toNewLine);
  await db().$transaction(async (tx) => {
    const counts = await saveLines(tx, run, lines, auth);
    await finishRun(tx, run.id, { ...counts, linesRead: lines.length, failed: 0 }, [], {
      syncedUntil: until,
    });
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'sales_import_run',
      entityId: run.id,
      newValue: { source: 'api', ...counts },
    });
  }, LONG);
  return getRun(run.id);
};
