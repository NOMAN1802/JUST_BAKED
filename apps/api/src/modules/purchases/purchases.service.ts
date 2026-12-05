import {
  PURCHASE_ATTACHMENT_MAX_BYTES,
  priceHistoryQuerySchema,
  purchaseAttachmentInputSchema,
  purchaseInputSchema,
  purchaseListQuerySchema,
  type PriceHistoryDto,
  type PurchaseAttachmentInput,
  type PurchaseAttachmentType,
  type PriceHistoryQuery,
  type PurchaseDto,
  type PurchaseInput,
  type PurchaseListQuery,
  type PurchaseSummaryDto,
  type RecordStatus,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { convertQty, D, dec, landedCosts, roundMoney, type Dec } from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { isoDate, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { resolveStore } from '../../lib/org';
import { peopleById, personOf } from '../../lib/people';
import { db, type Db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import {
  assertDateAllowed,
  assertEditable,
  assertNotOwnRecord,
  assertStatus,
} from '../../lib/workflow';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { notifyRoles, notifyUser } from '../notifications/notify';
import { receive, restateLot } from '../stock/stock.service';

const include = {
  supplier: true,
  lines: {
    include: { material: { include: { baseUnit: true } }, unit: true, lot: true },
    orderBy: { lineNo: 'asc' },
  },
  charges: true,
  // The details only: the file itself is read on its own route.
  attachment: {
    select: { fileName: true, mimeType: true, size: true, uploadedById: true, createdAt: true },
  },
} satisfies Prisma.PurchaseInclude;
type PurchaseRow = Prisma.PurchaseGetPayload<{ include: typeof include }>;

const s = (v: { toFixed(): string }) => v.toFixed();

export const toPurchaseDto = async (c: Db, p: PurchaseRow): Promise<PurchaseDto> => {
  const people = await peopleById(c, [
    p.createdById,
    p.approvedById,
    p.rejectedById,
    p.reversedById,
    p.attachment?.uploadedById ?? null,
  ]);
  return {
    id: p.id,
    number: p.number,
    date: isoDate(p.date),
    supplier: { id: p.supplier.id, name: p.supplier.name },
    invoiceNo: p.invoiceNo,
    note: p.note,
    storeId: p.storeId,
    status: p.status as RecordStatus,
    subtotal: s(p.subtotal),
    chargesTotal: s(p.chargesTotal),
    total: s(p.total),
    lines: p.lines.map((l) => ({
      id: l.id,
      lineNo: l.lineNo,
      material: {
        id: l.material.id,
        code: l.material.code,
        name: l.material.name,
        baseUnit: l.material.baseUnit.symbol,
      },
      unit: { id: l.unit.id, symbol: l.unit.symbol },
      qty: s(l.qty),
      unitPrice: s(l.unitPrice),
      baseQty: s(l.baseQty),
      basePrice: s(l.basePrice),
      lineValue: s(l.lineValue),
      chargeShare: s(l.chargeShare),
      landedUnitCost: s(l.landedUnitCost),
      priceFlag: l.priceFlag,
      lastBasePrice: l.lastBasePrice ? s(l.lastBasePrice) : null,
      lot: l.lot ? { id: l.lot.id, lotNo: l.lot.lotNo, qtyRemaining: s(l.lot.qtyRemaining) } : null,
    })),
    charges: p.charges.map((ch) => ({
      id: ch.id,
      kind: ch.kind as 'transport',
      label: ch.label,
      amount: s(ch.amount),
    })),
    attachment: p.attachment
      ? {
          fileName: p.attachment.fileName,
          mimeType: p.attachment.mimeType as PurchaseAttachmentType,
          size: p.attachment.size,
          uploadedBy: personOf(people, p.attachment.uploadedById)!,
          uploadedAt: p.attachment.createdAt.toISOString(),
        }
      : null,
    createdBy: personOf(people, p.createdById)!,
    createdAt: p.createdAt.toISOString(),
    submittedAt: p.submittedAt?.toISOString() ?? null,
    approvedBy: personOf(people, p.approvedById),
    approvedAt: p.approvedAt?.toISOString() ?? null,
    rejectedBy: personOf(people, p.rejectedById),
    rejectedAt: p.rejectedAt?.toISOString() ?? null,
    rejectionReason: p.rejectionReason,
    reversedBy: personOf(people, p.reversedById),
    reversedAt: p.reversedAt?.toISOString() ?? null,
    reversalReason: p.reversalReason,
    updatedAt: p.updatedAt.toISOString(),
  };
};

const load = async (c: Db, id: string) => {
  const p = await c.purchase.findUnique({ where: { id }, include });
  if (!p) throw AppError.notFound('Purchase');
  return p;
};

/** Last approved price per base unit for a material (FR-PUR-07), else its usual price. */
const lastBasePrice = async (
  c: Db,
  materialId: string,
  excludePurchaseId?: string,
): Promise<Dec | null> => {
  const last = await c.purchaseLine.findFirst({
    where: {
      materialId,
      purchase: {
        status: 'approved',
        ...(excludePurchaseId ? { NOT: { id: excludePurchaseId } } : {}),
      },
    },
    orderBy: [{ purchase: { date: 'desc' } }, { purchase: { approvedAt: 'desc' } }],
  });
  if (last) return dec(last.basePrice.toFixed());
  const m = await c.material.findUniqueOrThrow({ where: { id: materialId } });
  return dec(m.standardPrice.toFixed()).gt(0) ? dec(m.standardPrice.toFixed()) : null;
};

/**
 * Validates lines against master data, converts to base units (BR-01/02), spreads charges into
 * landed cost (SRS 5.2) and flags unusual prices (FR-PUR-07).
 */
const buildLines = async (
  c: Db,
  input: ReturnType<typeof purchaseInputSchema.parse>,
  purchaseId?: string,
) => {
  const materials = await c.material.findMany({
    where: { id: { in: input.lines.map((l) => l.materialId) } },
    include: { baseUnit: true, purchaseUnits: true },
  });
  const units = await c.unit.findMany({ where: { id: { in: input.lines.map((l) => l.unitId) } } });
  const pct = dec(await getSetting('purchase.priceVariancePct'));

  const prepared = [];
  for (const [i, l] of input.lines.entries()) {
    const material = materials.find((m) => m.id === l.materialId);
    const unit = units.find((u) => u.id === l.unitId);
    if (!material)
      throw AppError.badRequest(`Line ${i + 1}: material not found`, 'INVALID_REFERENCE');
    if (!material.active)
      throw AppError.badRequest(
        `Line ${i + 1}: ${material.name} is switched off`,
        'INACTIVE_REFERENCE',
      );
    if (!unit) throw AppError.badRequest(`Line ${i + 1}: unit not found`, 'INVALID_REFERENCE');
    const allowed =
      unit.id === material.baseUnitId || material.purchaseUnits.some((pu) => pu.unitId === unit.id);
    if (!allowed) {
      throw AppError.badRequest(
        `Line ${i + 1}: ${material.name} is not bought in ${unit.symbol}`,
        'UNIT_NOT_ALLOWED',
      );
    }
    const def = (u: typeof unit) => ({
      symbol: u.symbol,
      dimension: u.dimension as 'weight',
      factor: u.factor.toFixed(),
    });
    const opts = { countToWeightFactor: material.countToWeightFactor?.toFixed() ?? null };
    const perUnit = convertQty(1, def(unit), def(material.baseUnit), opts); // base units in one purchase unit
    const baseQty = dec(l.qty).times(perUnit);
    const basePrice = dec(l.unitPrice).dividedBy(perUnit);
    const last = await lastBasePrice(c, material.id, purchaseId);
    const flag =
      !!last && last.gt(0) && basePrice.minus(last).abs().dividedBy(last).times(100).gt(pct);
    prepared.push({ l, i, material, baseQty, basePrice, last, flag });
  }

  const chargesTotal = input.charges.reduce((a, ch) => a.plus(ch.amount), new D(0));
  const landed = landedCosts(
    prepared.map((p) => ({ qty: p.baseQty, unitPrice: p.basePrice })),
    chargesTotal,
  );
  const lines = prepared.map((p, idx) => ({
    lineNo: idx + 1,
    materialId: p.material.id,
    unitId: p.l.unitId,
    qty: p.l.qty,
    unitPrice: p.l.unitPrice,
    baseQty: p.baseQty.toDecimalPlaces(3).toFixed(3),
    basePrice: p.basePrice.toDecimalPlaces(6).toFixed(6),
    lineValue: roundMoney(landed[idx]!.lineValue),
    chargeShare: roundMoney(landed[idx]!.chargeShare),
    landedUnitCost: landed[idx]!.landedUnitCost.toDecimalPlaces(6).toFixed(6),
    priceFlag: p.flag,
    lastBasePrice: p.last ? p.last.toDecimalPlaces(6).toFixed(6) : null,
  }));
  const subtotal = landed.reduce((a, x) => a.plus(x.lineValue), new D(0));
  return {
    lines,
    charges: input.charges.map((ch) => ({
      kind: ch.kind,
      label: ch.label ?? null,
      amount: ch.amount,
    })),
    subtotal: roundMoney(subtotal),
    chargesTotal: roundMoney(chargesTotal),
    total: roundMoney(subtotal.plus(chargesTotal)),
  };
};

const checkSupplier = async (c: Db, supplierId: string) => {
  const supplier = await c.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) throw AppError.badRequest('Supplier not found', 'INVALID_REFERENCE');
  if (!supplier.active)
    throw AppError.badRequest(`Supplier "${supplier.name}" is switched off`, 'INACTIVE_REFERENCE');
};

export const listPurchases = async (raw: PurchaseListQuery) => {
  const q = purchaseListQuerySchema.parse(raw);
  const where: Prisma.PurchaseWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.supplierId ? { supplierId: q.supplierId } : {}),
    ...(q.from || q.to
      ? {
          date: {
            ...(q.from ? { gte: toDate(q.from) } : {}),
            ...(q.to ? { lte: toDate(q.to) } : {}),
          },
        }
      : {}),
    ...(q.search
      ? {
          OR: [
            { number: { contains: q.search, mode: 'insensitive' } },
            { invoiceNo: { contains: q.search, mode: 'insensitive' } },
            { supplier: { name: { contains: q.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db().purchase.findMany({
      where,
      include: { supplier: true, lines: { select: { priceFlag: true } } },
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().purchase.count({ where }),
  ]);
  const people = await peopleById(
    db(),
    rows.map((r) => r.createdById),
  );
  const data: PurchaseSummaryDto[] = rows.map((p) => ({
    id: p.id,
    number: p.number,
    date: isoDate(p.date),
    supplier: { id: p.supplier.id, name: p.supplier.name },
    invoiceNo: p.invoiceNo,
    status: p.status as RecordStatus,
    lineCount: p.lines.length,
    flaggedLines: p.lines.filter((l) => l.priceFlag).length,
    total: s(p.total),
    createdBy: personOf(people, p.createdById)!,
    createdAt: p.createdAt.toISOString(),
  }));
  return { data, meta: pageMeta(q.page, q.limit, total) };
};

export const getPurchase = async (id: string) => toPurchaseDto(db(), await load(db(), id));

/** FR-PUR-01/02: saves a draft. */
export const createPurchase = async (raw: PurchaseInput, auth: AuthContext, meta: AuditMeta) => {
  const input = purchaseInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    await checkSupplier(tx, input.supplierId);
    const store = await resolveStore(tx, auth);
    const built = await buildLines(tx, input);
    const p = await tx.purchase.create({
      data: {
        number: await nextNumber(tx, 'purchase', 'PUR-'),
        date: toDate(input.date),
        supplierId: input.supplierId,
        invoiceNo: input.invoiceNo ?? null,
        note: input.note ?? null,
        branchId: store.branchId,
        storeId: store.id,
        subtotal: built.subtotal,
        chargesTotal: built.chargesTotal,
        total: built.total,
        createdById: auth.userId,
        lines: { create: built.lines },
        charges: { create: built.charges },
      },
      include,
    });
    const dto = await toPurchaseDto(tx, p);
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'purchase',
      entityId: p.id,
      newValue: dto,
    });
    return dto;
  });
};

export const updatePurchase = async (
  id: string,
  raw: PurchaseInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const input = purchaseInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    const before = await load(tx, id);
    assertEditable(before, auth);
    await checkSupplier(tx, input.supplierId);
    const built = await buildLines(tx, input, id);
    await tx.purchaseLine.deleteMany({ where: { purchaseId: id } });
    await tx.purchaseCharge.deleteMany({ where: { purchaseId: id } });
    const p = await tx.purchase.update({
      where: { id },
      data: {
        status: 'draft',
        date: toDate(input.date),
        supplierId: input.supplierId,
        invoiceNo: input.invoiceNo ?? null,
        note: input.note ?? null,
        subtotal: built.subtotal,
        chargesTotal: built.chargesTotal,
        total: built.total,
        lines: { create: built.lines },
        charges: { create: built.charges },
      },
      include,
    });
    const dto = await toPurchaseDto(tx, p);
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'purchase',
      entityId: id,
      oldValue: await toPurchaseDto(tx, before),
      newValue: dto,
    });
    return dto;
  });
};

/** Drafts (never submitted for stock) can be discarded by their creator. */
export const deleteDraftPurchase = async (id: string, auth: AuthContext, meta: AuditMeta) => {
  await db().$transaction(async (tx) => {
    const p = await load(tx, id);
    assertEditable(p, auth);
    await tx.purchase.delete({ where: { id } });
    await writeAudit(tx, meta, {
      action: 'delete',
      entity: 'purchase',
      entityId: id,
      oldValue: await toPurchaseDto(tx, p),
    });
  });
};

// ---- FR-PUR-01: the optional attachment (supplier invoice or receipt).

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** The type from the file's first bytes; the name and the browser's type are not trusted. */
const sniffAttachmentType = (b: Buffer): PurchaseAttachmentType | null => {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
};

/** The last part of a path, without control characters. */
const cleanFileName = (name: string) =>
  // eslint-disable-next-line no-control-regex
  (name.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim() ||
  'attachment';

/** Locks the purchase row and checks it is still editable (draft or rejected). */
const lockEditable = async (tx: Db, id: string, auth: AuthContext) => {
  const p = await load(tx, id);
  assertEditable(p, auth);
  const { count } = await tx.purchase.updateMany({
    where: { id, status: { in: ['draft', 'rejected'] } },
    data: { updatedAt: new Date() },
  });
  if (count === 0) throw AppError.conflict('This purchase can no longer be changed', 'NOT_EDITABLE');
  return p;
};

const attachmentDetails = (a: { fileName: string; mimeType: string; size: number }) => ({
  fileName: a.fileName,
  mimeType: a.mimeType,
  size: a.size,
});

/** Adds or replaces the attachment while the purchase can still be edited (BR-13). */
export const savePurchaseAttachment = async (
  id: string,
  raw: PurchaseAttachmentInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const input = purchaseAttachmentInputSchema.parse(raw);
  const content = input.content.replace(/\s/g, '');
  if (!BASE64.test(content) || content.length % 4 !== 0)
    throw AppError.badRequest('The file could not be read', 'BAD_FILE');
  const data = Buffer.from(content, 'base64');
  if (data.length === 0) throw AppError.badRequest('The file is empty', 'BAD_FILE');
  if (data.length > PURCHASE_ATTACHMENT_MAX_BYTES)
    throw AppError.badRequest('The file is larger than 5 MB', 'FILE_TOO_LARGE');
  const mimeType = sniffAttachmentType(data);
  if (!mimeType)
    throw AppError.badRequest('Attach a PDF, JPEG or PNG file', 'UNSUPPORTED_FILE');
  const fileName = cleanFileName(input.fileName);

  return db().$transaction(async (tx) => {
    const before = await lockEditable(tx, id, auth);
    const row = { fileName, mimeType, size: data.length, data, uploadedById: auth.userId };
    await tx.purchaseAttachment.upsert({
      where: { purchaseId: id },
      create: { purchaseId: id, ...row },
      update: { ...row, createdAt: new Date() },
    });
    await writeAudit(tx, meta, {
      action: before.attachment ? 'update' : 'create',
      entity: 'purchase_attachment',
      entityId: id,
      oldValue: before.attachment ? attachmentDetails(before.attachment) : undefined,
      newValue: attachmentDetails(row),
    });
    return toPurchaseDto(tx, await load(tx, id));
  });
};

export const removePurchaseAttachment = async (id: string, auth: AuthContext, meta: AuditMeta) =>
  db().$transaction(async (tx) => {
    const before = await lockEditable(tx, id, auth);
    if (!before.attachment) throw AppError.notFound('Attachment');
    await tx.purchaseAttachment.delete({ where: { purchaseId: id } });
    await writeAudit(tx, meta, {
      action: 'delete',
      entity: 'purchase_attachment',
      entityId: id,
      oldValue: attachmentDetails(before.attachment),
    });
    return toPurchaseDto(tx, await load(tx, id));
  });

/** The file itself, for anyone who can view purchases. */
export const getPurchaseAttachmentFile = async (id: string) => {
  const a = await db().purchaseAttachment.findUnique({
    where: { purchaseId: id },
    select: { fileName: true, mimeType: true, data: true },
  });
  if (!a) throw AppError.notFound('Attachment');
  return { fileName: a.fileName, mimeType: a.mimeType, data: Buffer.from(a.data) };
};

/** Moves a record between statuses only if nobody else changed it first. */
const claim = async (
  tx: Db,
  id: string,
  from: string[],
  data: Prisma.PurchaseUpdateManyMutationInput,
) => {
  const { count } = await tx.purchase.updateMany({ where: { id, status: { in: from } }, data });
  if (count !== 1)
    throw AppError.conflict(
      'This purchase was changed by someone else. Reload and try again.',
      'STALE',
    );
};

/** FR-PUR-03: send for the Manager's approval. */
export const submitPurchase = async (id: string, auth: AuthContext, meta: AuditMeta) =>
  db().$transaction(async (tx) => {
    const p = await load(tx, id);
    assertEditable(p, auth);
    await assertDateAllowed(isoDate(p.date), auth);
    await claim(tx, id, ['draft', 'rejected'], { status: 'submitted', submittedAt: new Date() });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'purchase',
      entityId: id,
      oldValue: { status: p.status },
      newValue: { status: 'submitted' },
    });
    const flagged = p.lines.filter((l) => l.priceFlag).length;
    await notifyRoles(
      tx,
      'approval_requested',
      {
        title: `Purchase ${p.number} needs approval`,
        body: `${p.supplier.name} · ৳${p.total.toFixed(2)}${flagged ? ` · ${flagged} price${flagged > 1 ? 's' : ''} flagged` : ''}`,
        link: `/purchases/${id}`,
        entity: 'purchase',
        entityId: id,
      },
      { permission: 'purchases:approve', excludeUserId: auth.userId },
    );
    return toPurchaseDto(tx, await load(tx, id));
  });

/** FR-PUR-04: approval creates one price-tagged lot per line and adds it to stock. */
export const approvePurchase = async (id: string, auth: AuthContext, meta: AuditMeta) =>
  db().$transaction(
    async (tx) => {
      const p = await load(tx, id);
      assertStatus(p, 'submitted');
      assertNotOwnRecord(p, auth);
      await claim(tx, id, ['submitted'], {
        status: 'approved',
        approvedById: auth.userId,
        approvedAt: new Date(),
      });
      for (const l of p.lines) {
        await receive(tx, {
          materialId: l.materialId,
          storeId: p.storeId,
          branchId: p.branchId,
          txnType: 'purchase',
          txnId: p.id,
          txnRef: p.number,
          txnDate: p.date,
          userId: auth.userId,
          qty: l.baseQty.toFixed(),
          unitCost: l.landedUnitCost.toFixed(),
          source: 'purchase',
          sourceId: p.id,
          purchaseLineId: l.id,
          supplierId: p.supplierId,
        });
      }
      await writeAudit(tx, meta, {
        action: 'approve',
        entity: 'purchase',
        entityId: id,
        oldValue: { status: 'submitted' },
        newValue: { status: 'approved' },
      });
      await notifyUser(tx, p.createdById, 'approval_result', {
        title: `Purchase ${p.number} approved`,
        body: 'The stock has been added.',
        link: `/purchases/${id}`,
        entity: 'purchase',
        entityId: id,
      });
      return toPurchaseDto(tx, await load(tx, id));
    },
    { timeout: 30_000 },
  );

export const rejectPurchase = async (
  id: string,
  reason: string,
  auth: AuthContext,
  meta: AuditMeta,
) =>
  db().$transaction(async (tx) => {
    const p = await load(tx, id);
    assertStatus(p, 'submitted');
    assertNotOwnRecord(p, auth);
    await claim(tx, id, ['submitted'], {
      status: 'rejected',
      rejectedById: auth.userId,
      rejectedAt: new Date(),
      rejectionReason: reason,
    });
    await writeAudit(tx, meta, {
      action: 'reject',
      entity: 'purchase',
      entityId: id,
      newValue: { status: 'rejected', reason },
    });
    await notifyUser(tx, p.createdById, 'approval_result', {
      title: `Purchase ${p.number} was rejected`,
      body: reason,
      link: `/purchases/${id}`,
      entity: 'purchase',
      entityId: id,
    });
    return toPurchaseDto(tx, await load(tx, id));
  });

/**
 * FR-PUR-05 / BR-13: an approved purchase is never edited. The Admin can reverse it while none of
 * its stock has been used; otherwise corrections go through a stock adjustment.
 */
export const reversePurchase = async (
  id: string,
  reason: string,
  auth: AuthContext,
  meta: AuditMeta,
) =>
  db().$transaction(
    async (tx) => {
      const p = await load(tx, id);
      assertStatus(p, 'approved');
      const used = p.lines.filter((l) => l.lot && !l.lot.qtyRemaining.equals(l.lot.qtyIn));
      if (used.length) {
        throw AppError.conflict(
          `Stock from this purchase has already been used (${used.map((l) => l.lot!.lotNo).join(', ')}). Correct it with a stock adjustment instead.`,
          'LOT_USED',
        );
      }
      await claim(tx, id, ['approved'], {
        status: 'reversed',
        reversedById: auth.userId,
        reversedAt: new Date(),
        reversalReason: reason,
      });
      for (const l of p.lines) {
        if (!l.lot) continue;
        await restateLot(tx, l.lot.id, 0, l.lot.unitCost.toFixed(), {
          materialId: l.materialId,
          storeId: p.storeId,
          branchId: p.branchId,
          txnType: 'reversal',
          txnId: p.id,
          txnRef: p.number,
          txnDate: p.date,
          userId: auth.userId,
        });
      }
      await writeAudit(tx, meta, {
        action: 'reverse',
        entity: 'purchase',
        entityId: id,
        newValue: { status: 'reversed', reason },
      });
      return toPurchaseDto(tx, await load(tx, id));
    },
    { timeout: 30_000 },
  );

/** FR-PUR-06: price per base unit over time, with last / lowest / highest / average. */
export const priceHistory = async (raw: PriceHistoryQuery): Promise<PriceHistoryDto> => {
  const q = priceHistoryQuerySchema.parse(raw);
  const material = await db().material.findUnique({
    where: { id: q.materialId },
    include: { baseUnit: true },
  });
  if (!material) throw AppError.notFound('Material');
  const lines = await db().purchaseLine.findMany({
    where: {
      materialId: q.materialId,
      purchase: {
        status: 'approved',
        ...(q.supplierId ? { supplierId: q.supplierId } : {}),
        ...(q.from || q.to
          ? {
              date: {
                ...(q.from ? { gte: toDate(q.from) } : {}),
                ...(q.to ? { lte: toDate(q.to) } : {}),
              },
            }
          : {}),
      },
    },
    include: { purchase: { include: { supplier: true } } },
    orderBy: [{ purchase: { date: 'asc' } }, { purchase: { approvedAt: 'asc' } }],
  });
  const prices = lines.map((l) => dec(l.basePrice.toFixed()));
  const qtys = lines.map((l) => dec(l.baseQty.toFixed()));
  const totalQty = qtys.reduce((a, b) => a.plus(b), new D(0));
  // Average weighted by quantity, so one small top-up does not skew it.
  const avg = totalQty.gt(0)
    ? prices.reduce((a, p, i) => a.plus(p.times(qtys[i]!)), new D(0)).dividedBy(totalQty)
    : null;
  const fmt = (v: Dec | null | undefined) => (v ? v.toDecimalPlaces(4).toFixed() : null);
  return {
    material: {
      id: material.id,
      code: material.code,
      name: material.name,
      baseUnit: material.baseUnit.symbol,
    },
    points: lines.map((l) => ({
      date: isoDate(l.purchase.date),
      purchaseId: l.purchaseId,
      purchaseNumber: l.purchase.number,
      supplier: l.purchase.supplier.name,
      basePrice: fmt(dec(l.basePrice.toFixed()))!,
      landedUnitCost: fmt(dec(l.landedUnitCost.toFixed()))!,
      baseQty: l.baseQty.toFixed(),
    })),
    stats: {
      last: fmt(prices.at(-1)),
      lowest: fmt(prices.length ? D.min(...prices) : null),
      highest: fmt(prices.length ? D.max(...prices) : null),
      average: fmt(avg),
    },
  };
};
