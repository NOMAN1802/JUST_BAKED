import {
  oilBatchInputSchema,
  oilBatchListQuerySchema,
  oilCloseSchema,
  oilTopUpSchema,
  type OilBatchDto,
  type OilBatchInput,
  type OilBatchListQuery,
  type OilBatchStatus,
  type OilBatchSummaryDto,
  type OilCloseInput,
  type OilOptionsDto,
  type OilTopUpInput,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { allocateOilBatch, closeOilBatch, dec, outputWeightKg } from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { daysAgo, isoDate, todayDhaka, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { resolveKitchen, resolveStore } from '../../lib/org';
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
import { recostProduction } from '../production/production.costing';
import { foodItemRef } from '../recipes/recipes.service';
import { consume, receive } from '../stock/stock.service';

const s = (v: { toFixed(): string }) => v.toFixed();

const include = {
  kitchen: true,
  material: { include: { baseUnit: true } },
  issues: { orderBy: { createdAt: 'asc' } },
  links: {
    include: { production: { include: { foodItem: { include: { section: true, unit: true } } } } },
    orderBy: { createdAt: 'asc' },
  },
  carriedFrom: { select: { id: true, number: true } },
  carriedTo: { select: { id: true, number: true } },
  productions: {
    where: { status: { in: ['draft', 'submitted', 'rejected'] } },
    select: { id: true, number: true, status: true },
  },
} satisfies Prisma.OilBatchInclude;
type BatchRow = Prisma.OilBatchGetPayload<{ include: typeof include }>;

const isStale = (status: string, date: Date, days: number) =>
  status === 'open' && daysAgo(isoDate(date)) > days;

const toDto = async (c: Db, b: BatchRow): Promise<OilBatchDto> => {
  const people = await peopleById(c, [
    b.createdById,
    b.approvedById,
    b.rejectedById,
    b.closedById,
    b.closeRequestedById,
    ...b.issues.map((i) => i.createdById),
  ]);
  const days = await getSetting('oil.reminderDays');
  const issuedQty = dec(b.issuedQty.toFixed());
  return {
    id: b.id,
    number: b.number,
    date: isoDate(b.date),
    kitchen: { id: b.kitchen.id, name: b.kitchen.name },
    material: {
      id: b.material.id,
      code: b.material.code,
      name: b.material.name,
      unit: b.material.baseUnit.symbol,
    },
    status: b.status as OilBatchStatus,
    issuedQty: issuedQty.toFixed(),
    issuedCost: b.issuedCost.toFixed(2),
    linkCount: b.links.length,
    netCost: b.netCost ? b.netCost.toFixed(2) : null,
    stale: isStale(b.status, b.date, Number(days)),
    createdBy: personOf(people, b.createdById)!,
    note: b.note,
    splitMethod: b.splitMethod as 'output_weight',
    carriedFrom: b.carriedFrom,
    carriedTo: b.carriedTo,
    issues: b.issues.map((i) => ({
      id: i.id,
      kind: i.kind as 'open',
      status: i.status as 'pending',
      date: isoDate(i.date),
      qty: s(i.qty),
      cost: i.cost ? i.cost.toFixed(2) : null,
      note: i.note,
      createdBy: personOf(people, i.createdById)!,
    })),
    links: b.links.map((l) => {
      const p = l.production;
      const kg = outputWeightKg(
        p.actualOutput!.toFixed(),
        { dimension: p.foodItem.unit.dimension, factor: p.foodItem.unit.factor.toFixed() },
        p.foodItem.weightPerUnitKg?.toFixed() ?? null,
      );
      return {
        production: {
          id: p.id,
          number: p.number,
          date: isoDate(p.date),
          foodItem: foodItemRef(p.foodItem),
          actualOutput: s(p.actualOutput!),
          outputKg: kg ? kg.toFixed() : null,
        },
        sharePct: l.sharePct ? s(l.sharePct) : null,
        allocatedCost: l.allocatedCost ? l.allocatedCost.toFixed(2) : null,
      };
    }),
    pendingProductions: b.productions,
    close: b.remainingAction
      ? {
          remainingQty: s(b.remainingQty!),
          remainingAction: b.remainingAction as 'discard',
          discardReason: b.discardReason,
          remainingValue: b.remainingValue ? b.remainingValue.toFixed(2) : null,
          requestedBy: personOf(people, b.closeRequestedById),
          closedBy: personOf(people, b.closedById),
          closedAt: b.closedAt?.toISOString() ?? null,
        }
      : null,
    avgUnitCost: issuedQty.gt(0)
      ? dec(b.issuedCost.toFixed()).dividedBy(issuedQty).toDecimalPlaces(4).toFixed()
      : null,
    submittedAt: b.submittedAt?.toISOString() ?? null,
    approvedBy: personOf(people, b.approvedById),
    approvedAt: b.approvedAt?.toISOString() ?? null,
    rejectedBy: personOf(people, b.rejectedById),
    rejectedAt: b.rejectedAt?.toISOString() ?? null,
    rejectionReason: b.rejectionReason,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
};

const load = async (c: Db, id: string, kitchenId: string | null) => {
  const b = await c.oilBatch.findUnique({ where: { id }, include });
  if (!b || (kitchenId && b.kitchenId !== kitchenId)) throw AppError.notFound('Oil batch');
  return b;
};

const claim = async (
  tx: Db,
  id: string,
  from: string[],
  data: Prisma.OilBatchUpdateManyMutationInput,
) => {
  const { count } = await tx.oilBatch.updateMany({ where: { id, status: { in: from } }, data });
  if (count !== 1)
    throw AppError.conflict(
      'This oil batch was changed by someone else. Reload and try again.',
      'STALE',
    );
};

const checkMaterial = async (c: Db, materialId: string) => {
  const m = await c.material.findUnique({ where: { id: materialId } });
  if (!m) throw AppError.badRequest('Material not found', 'INVALID_REFERENCE');
  if (!m.active) throw AppError.badRequest(`${m.name} is switched off`, 'INACTIVE_REFERENCE');
  if (!m.isReusable)
    throw AppError.badRequest(
      `${m.name} is not a reusable material, so it cannot be an oil batch`,
      'NOT_REUSABLE',
    );
  return m;
};

const approvers = { permission: 'oilBatches:approve' as const };

export const listOilBatches = async (raw: OilBatchListQuery, kitchenId: string | null) => {
  const q = oilBatchListQuerySchema.parse(raw);
  const where: Prisma.OilBatchWhereInput = {
    ...(kitchenId ? { kitchenId } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.materialId ? { materialId: q.materialId } : {}),
    ...(q.search ? { number: { contains: q.search, mode: 'insensitive' } } : {}),
  };
  const [rows, total, days] = await Promise.all([
    db().oilBatch.findMany({
      where,
      include: {
        kitchen: true,
        material: { include: { baseUnit: true } },
        _count: { select: { links: true } },
      },
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().oilBatch.count({ where }),
    getSetting('oil.reminderDays'),
  ]);
  const people = await peopleById(
    db(),
    rows.map((r) => r.createdById),
  );
  const data: OilBatchSummaryDto[] = rows.map((b) => ({
    id: b.id,
    number: b.number,
    date: isoDate(b.date),
    kitchen: { id: b.kitchen.id, name: b.kitchen.name },
    material: {
      id: b.material.id,
      code: b.material.code,
      name: b.material.name,
      unit: b.material.baseUnit.symbol,
    },
    status: b.status as OilBatchStatus,
    issuedQty: s(b.issuedQty),
    issuedCost: b.issuedCost.toFixed(2),
    linkCount: b._count.links,
    netCost: b.netCost ? b.netCost.toFixed(2) : null,
    stale: isStale(b.status, b.date, Number(days)),
    createdBy: personOf(people, b.createdById)!,
  }));
  return { data, meta: pageMeta(q.page, q.limit, total) };
};

export const getOilBatch = async (id: string, kitchenId: string | null) =>
  toDto(db(), await load(db(), id, kitchenId));

/** FR-OIL-01: a draft batch with its opening issue; stock leaves the store only on approval. */
export const createOilBatch = async (
  raw: OilBatchInput,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) => {
  const input = oilBatchInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    await checkMaterial(tx, input.materialId);
    const store = await resolveStore(tx, auth);
    const kitchen = await resolveKitchen(tx, auth, scope, store.branchId);
    const b = await tx.oilBatch.create({
      data: {
        number: await nextNumber(tx, 'oil_batch', 'OIL-'),
        date: toDate(input.date),
        branchId: store.branchId,
        storeId: store.id,
        kitchenId: kitchen.id,
        materialId: input.materialId,
        splitMethod: await getSetting('oil.defaultSplitMethod'),
        note: input.note ?? null,
        createdById: auth.userId,
        issues: {
          create: {
            kind: 'open',
            date: toDate(input.date),
            qty: input.qty,
            createdById: auth.userId,
          },
        },
      },
      include,
    });
    const dto = await toDto(tx, b);
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'oil_batch',
      entityId: b.id,
      newValue: dto,
    });
    return dto;
  });
};

export const updateOilBatch = async (
  id: string,
  raw: OilBatchInput,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) => {
  const input = oilBatchInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    const before = await load(tx, id, scope);
    assertEditable(before, auth);
    await checkMaterial(tx, input.materialId);
    await tx.oilBatchIssue.updateMany({
      where: { batchId: id, kind: 'open' },
      data: { qty: input.qty, date: toDate(input.date) },
    });
    const b = await tx.oilBatch.update({
      where: { id },
      data: {
        status: 'draft',
        date: toDate(input.date),
        materialId: input.materialId,
        note: input.note ?? null,
      },
      include,
    });
    const dto = await toDto(tx, b);
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'oil_batch',
      entityId: id,
      oldValue: await toDto(tx, before),
      newValue: dto,
    });
    return dto;
  });
};

export const deleteDraftOilBatch = async (
  id: string,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) => {
  await db().$transaction(async (tx) => {
    const b = await load(tx, id, scope);
    assertEditable(b, auth);
    if (b.productions.length)
      throw AppError.conflict('A production names this batch. Change it first.', 'IN_USE');
    await tx.oilBatch.delete({ where: { id } });
    await writeAudit(tx, meta, {
      action: 'delete',
      entity: 'oil_batch',
      entityId: id,
      oldValue: await toDto(tx, b),
    });
  });
};

export const submitOilBatch = async (
  id: string,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(async (tx) => {
    const b = await load(tx, id, scope);
    assertEditable(b, auth);
    await assertDateAllowed(isoDate(b.date), auth);
    await claim(tx, id, ['draft', 'rejected'], { status: 'submitted', submittedAt: new Date() });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'oil_batch',
      entityId: id,
      newValue: { status: 'submitted' },
    });
    const qty = b.issues.find((i) => i.kind === 'open')?.qty;
    await notifyRoles(
      tx,
      'approval_requested',
      {
        title: `Oil batch ${b.number} needs approval`,
        body: `${b.material.name} · ${qty ? s(qty) : '?'} ${b.material.baseUnit.symbol} · ${b.kitchen.name}`,
        link: `/oil-batches/${id}`,
        entity: 'oil_batch',
        entityId: id,
      },
      { ...approvers, excludeUserId: auth.userId },
    );
    return toDto(tx, await load(tx, id, null));
  });

/** Takes a pending issue's oil from store stock FIFO and adds it to the batch (FR-OIL-01/03). */
const postIssue = async (tx: Db, b: BatchRow, issueId: string, auth: AuthContext) => {
  const issue = b.issues.find((i) => i.id === issueId);
  if (!issue || issue.status !== 'pending')
    throw AppError.conflict('This issue is not waiting for approval', 'WRONG_STATUS');
  const { count } = await tx.oilBatchIssue.updateMany({
    where: { id: issueId, status: 'pending' },
    data: { status: 'posted', approvedById: auth.userId, approvedAt: new Date() },
  });
  if (count !== 1)
    throw AppError.conflict(
      'This issue was changed by someone else. Reload and try again.',
      'STALE',
    );
  const taken = await consume(tx, {
    materialId: b.materialId,
    storeId: b.storeId,
    branchId: b.branchId,
    txnType: 'oil_batch_issue',
    txnId: b.id,
    txnRef: b.number,
    txnDate: issue.date,
    userId: auth.userId,
    qty: issue.qty.toFixed(),
  });
  await tx.oilBatchIssue.update({
    where: { id: issueId },
    data: { cost: taken.totalCost.toDecimalPlaces(4).toFixed(4) },
  });
  await tx.oilBatch.update({
    where: { id: b.id },
    data: {
      issuedQty: { increment: issue.qty },
      issuedCost: { increment: taken.totalCost.toDecimalPlaces(4).toFixed(4) },
    },
  });
  return taken;
};

/** FR-OIL-01: on the Manager's approval the oil leaves store stock FIFO and the batch opens. */
export const approveOilBatch = async (
  id: string,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(
    async (tx) => {
      const b = await load(tx, id, scope);
      assertStatus(b, 'submitted');
      assertNotOwnRecord(b, auth);
      await claim(tx, id, ['submitted'], {
        status: 'open',
        approvedById: auth.userId,
        approvedAt: new Date(),
      });
      await postIssue(tx, b, b.issues.find((i) => i.kind === 'open')!.id, auth);
      await writeAudit(tx, meta, {
        action: 'approve',
        entity: 'oil_batch',
        entityId: id,
        newValue: { status: 'open' },
      });
      await notifyUser(tx, b.createdById, 'approval_result', {
        title: `Oil batch ${b.number} is open`,
        body: 'The oil has been issued from the store.',
        link: `/oil-batches/${id}`,
        entity: 'oil_batch',
        entityId: id,
      });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );

export const rejectOilBatch = async (
  id: string,
  reason: string,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(async (tx) => {
    const b = await load(tx, id, scope);
    assertStatus(b, 'submitted');
    assertNotOwnRecord(b, auth);
    await claim(tx, id, ['submitted'], {
      status: 'rejected',
      rejectedById: auth.userId,
      rejectedAt: new Date(),
      rejectionReason: reason,
    });
    await writeAudit(tx, meta, {
      action: 'reject',
      entity: 'oil_batch',
      entityId: id,
      newValue: { status: 'rejected', reason },
    });
    await notifyUser(tx, b.createdById, 'approval_result', {
      title: `Oil batch ${b.number} was rejected`,
      body: reason,
      link: `/oil-batches/${id}`,
      entity: 'oil_batch',
      entityId: id,
    });
    return toDto(tx, await load(tx, id, null));
  });

/** FR-OIL-03: asks for more oil; it is issued from stock when the Manager approves. */
export const requestTopUp = async (
  id: string,
  raw: OilTopUpInput,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) => {
  const input = oilTopUpSchema.parse(raw);
  return db().$transaction(async (tx) => {
    const b = await load(tx, id, scope);
    assertStatus(b, 'open');
    const issue = await tx.oilBatchIssue.create({
      data: {
        batchId: id,
        kind: 'top_up',
        date: toDate(todayDhaka()),
        qty: input.qty,
        note: input.note ?? null,
        createdById: auth.userId,
      },
    });
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'oil_top_up',
      entityId: issue.id,
      newValue: { batch: b.number, qty: input.qty },
    });
    await notifyRoles(
      tx,
      'approval_requested',
      {
        title: `Top-up for oil batch ${b.number}`,
        body: `${input.qty} ${b.material.baseUnit.symbol} of ${b.material.name}`,
        link: `/oil-batches/${id}`,
        entity: 'oil_batch',
        entityId: id,
      },
      { ...approvers, excludeUserId: auth.userId },
    );
    return toDto(tx, await load(tx, id, null));
  });
};

export const decideTopUp = async (
  id: string,
  issueId: string,
  approve: boolean,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(
    async (tx) => {
      const b = await load(tx, id, scope);
      assertStatus(b, 'open');
      const issue = b.issues.find((i) => i.id === issueId && i.kind === 'top_up');
      if (!issue) throw AppError.notFound('Top-up');
      assertNotOwnRecord({ status: 'submitted', createdById: issue.createdById }, auth);
      if (approve) await postIssue(tx, b, issueId, auth);
      else {
        const { count } = await tx.oilBatchIssue.updateMany({
          where: { id: issueId, status: 'pending' },
          data: { status: 'rejected', approvedById: auth.userId, approvedAt: new Date() },
        });
        if (count !== 1)
          throw AppError.conflict('This top-up is not waiting for approval', 'WRONG_STATUS');
      }
      await writeAudit(tx, meta, {
        action: approve ? 'approve' : 'reject',
        entity: 'oil_top_up',
        entityId: issueId,
        newValue: { batch: b.number, qty: s(issue.qty) },
      });
      await notifyUser(tx, issue.createdById, 'approval_result', {
        title: `Top-up for ${b.number} ${approve ? 'approved' : 'rejected'}`,
        body: `${s(issue.qty)} ${b.material.baseUnit.symbol}`,
        link: `/oil-batches/${id}`,
        entity: 'oil_batch',
        entityId: id,
      });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );

/**
 * FR-OIL-04..06, SRS 5.4: works out B, splits it over the linked productions (their cost becomes
 * final, FR-CST-02), and carries forward or returns the leftover oil at the batch cost per unit.
 */
const finishClose = async (tx: Db, b: BatchRow, auth: AuthContext) => {
  const posted = b.issues.filter((i) => i.status === 'posted');
  const result = closeOilBatch({
    issues: posted.map((i) => ({ qty: i.qty.toFixed(), cost: i.cost!.toFixed() })),
    remainingQty: b.remainingQty!.toFixed(),
    remainingAction: b.remainingAction as 'discard',
  });

  if (b.links.length) {
    const method = b.splitMethod as 'output_weight' | 'staff_estimate';
    const missing: string[] = [];
    const links = b.links.map((l) => {
      const p = l.production;
      const kg = outputWeightKg(
        p.actualOutput!.toFixed(),
        { dimension: p.foodItem.unit.dimension, factor: p.foodItem.unit.factor.toFixed() },
        p.foodItem.weightPerUnitKg?.toFixed() ?? null,
      );
      if (method === 'output_weight' && !kg) missing.push(p.foodItem.name);
      return {
        productionId: p.id,
        actualOutput: kg?.toFixed() ?? '0',
        weightPerUnitKg: '1',
        sharePct: l.sharePct?.toFixed(),
      };
    });
    if (missing.length)
      throw AppError.badRequest(
        `Set a weight per unit for ${[...new Set(missing)].join(', ')} (Setup → Food items), or split by staff estimate`,
        'NO_WEIGHT',
      );
    for (const a of allocateOilBatch(result.netCost, links, method)) {
      await tx.oilBatchLink.update({
        where: { productionId: a.productionId },
        data: { allocatedCost: a.allocatedCost.toFixed(2) },
      });
      await recostProduction(
        tx,
        a.productionId,
        { oilCost: a.allocatedCost, costStatus: 'final' },
        { ref: `${b.number} oil share`, userId: auth.userId },
      );
    }
  }

  const today = toDate(todayDhaka());
  let carriedToId: string | null = null;
  if (result.carryForward) {
    const cost = result.carryForward.qty.times(result.carryForward.unitCost).toDecimalPlaces(4);
    const next = await tx.oilBatch.create({
      data: {
        number: await nextNumber(tx, 'oil_batch', 'OIL-'),
        date: today,
        branchId: b.branchId,
        storeId: b.storeId,
        kitchenId: b.kitchenId,
        materialId: b.materialId,
        status: 'open',
        splitMethod: await getSetting('oil.defaultSplitMethod'),
        carriedFromId: b.id,
        issuedQty: result.carryForward.qty.toFixed(3),
        issuedCost: cost.toFixed(4),
        note: `Carried forward from ${b.number}`,
        createdById: auth.userId,
        approvedById: auth.userId,
        approvedAt: new Date(),
        issues: {
          create: {
            kind: 'carry_in',
            status: 'posted',
            date: today,
            qty: result.carryForward.qty.toFixed(3),
            cost: cost.toFixed(4),
            createdById: auth.userId,
            approvedById: auth.userId,
            approvedAt: new Date(),
          },
        },
      },
    });
    carriedToId = next.id;
  }
  if (result.returnToStock) {
    await receive(tx, {
      materialId: b.materialId,
      storeId: b.storeId,
      branchId: b.branchId,
      txnType: 'return',
      txnId: b.id,
      txnRef: `${b.number} return`,
      txnDate: today,
      userId: auth.userId,
      qty: result.returnToStock.qty,
      unitCost: result.returnToStock.unitCost.toDecimalPlaces(6),
      source: 'return',
      sourceId: b.id,
    });
  }
  await tx.oilBatch.update({
    where: { id: b.id },
    data: {
      status: 'closed',
      remainingValue: result.remainingValue.toFixed(2),
      netCost: result.netCost.toFixed(2),
      closedById: auth.userId,
      closedAt: new Date(),
    },
  });
  return carriedToId;
};

/** FR-OIL-04: staff close the batch; throwing leftover oil away waits for the Manager. */
export const closeBatch = async (
  id: string,
  raw: OilCloseInput,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) => {
  const input = oilCloseSchema.parse(raw);
  return db().$transaction(
    async (tx) => {
      const b = await load(tx, id, scope);
      assertStatus(b, 'open');
      if (b.issues.some((i) => i.status === 'pending'))
        throw AppError.conflict(
          'A top-up is waiting for approval. Approve or reject it first.',
          'PENDING_TOP_UP',
        );
      if (b.productions.length)
        throw AppError.conflict(
          `Productions ${b.productions.map((p) => p.number).join(', ')} still name this batch. Approve or reject them first.`,
          'PENDING_PRODUCTIONS',
        );
      const remaining = dec(input.remainingQty);
      if (remaining.gt(b.issuedQty.toFixed()))
        throw AppError.badRequest(
          `Remaining oil cannot be more than the ${s(b.issuedQty)} ${b.material.baseUnit.symbol} issued`,
          'TOO_MUCH',
        );
      if (input.splitMethod === 'staff_estimate') {
        const linked = new Set(b.links.map((l) => l.productionId));
        const given = new Map(input.shares.map((x) => [x.productionId, x.sharePct]));
        if (
          [...linked].some((p) => !given.has(p)) ||
          input.shares.some((x) => !linked.has(x.productionId))
        )
          throw AppError.badRequest('Give a share for every linked production', 'SHARES_MISSING');
        const total = input.shares.reduce((a, x) => a.plus(x.sharePct), dec(0));
        if (b.links.length && !total.eq(100))
          throw AppError.badRequest(
            `Shares total ${total.toString()}%, not 100%`,
            'SHARES_NOT_100',
          );
        for (const x of input.shares)
          await tx.oilBatchLink.update({
            where: { productionId: x.productionId },
            data: { sharePct: x.sharePct },
          });
      }
      const needsApproval = input.remainingAction === 'discard' && remaining.gt(0);
      await claim(tx, id, ['open'], {
        status: needsApproval ? 'closing' : 'open',
        splitMethod: input.splitMethod,
        remainingQty: remaining.toFixed(3),
        remainingAction: input.remainingAction,
        discardReason: input.remainingAction === 'discard' ? (input.discardReason ?? null) : null,
        closeRequestedById: auth.userId,
        closeRequestedAt: new Date(),
      });
      let carriedToId: string | null = null;
      if (needsApproval) {
        await notifyRoles(
          tx,
          'approval_requested',
          {
            title: `Oil batch ${b.number}: discard needs approval`,
            body: `${remaining.toString()} ${b.material.baseUnit.symbol} to throw away · ${input.discardReason ?? ''}`,
            link: `/oil-batches/${id}`,
            entity: 'oil_batch',
            entityId: id,
          },
          { ...approvers, excludeUserId: auth.userId },
        );
      } else {
        carriedToId = await finishClose(tx, await load(tx, id, null), auth);
      }
      await writeAudit(tx, meta, {
        action: 'update',
        entity: 'oil_batch',
        entityId: id,
        newValue: { status: needsApproval ? 'closing' : 'closed', ...input, carriedToId },
      });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );
};

/** FR-OIL-04: the Manager approves or refuses throwing the leftover oil away. */
export const decideClose = async (
  id: string,
  approve: boolean,
  reason: string | null,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(
    async (tx) => {
      const b = await load(tx, id, scope);
      assertStatus(b, 'closing');
      assertNotOwnRecord(
        { status: 'closing', createdById: b.closeRequestedById ?? b.createdById },
        auth,
      );
      if (approve) {
        await claim(tx, id, ['closing'], { status: 'open' });
        await finishClose(tx, await load(tx, id, null), auth);
      } else {
        await claim(tx, id, ['closing'], {
          status: 'open',
          remainingQty: null,
          remainingAction: null,
          discardReason: null,
          closeRequestedById: null,
          closeRequestedAt: null,
        });
      }
      await writeAudit(tx, meta, {
        action: approve ? 'approve' : 'reject',
        entity: 'oil_batch',
        entityId: id,
        newValue: { close: approve ? 'approved' : 'refused', reason },
      });
      if (b.closeRequestedById)
        await notifyUser(tx, b.closeRequestedById, 'approval_result', {
          title: approve ? `Oil batch ${b.number} closed` : `Discard for ${b.number} refused`,
          body: approve
            ? 'The leftover oil was discarded and the cost shared out.'
            : (reason ?? 'The batch stays open.'),
          link: `/oil-batches/${id}`,
          entity: 'oil_batch',
          entityId: id,
        });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );

/** Reusable materials and their store stock, for opening a batch. */
export const oilOptions = async (auth: AuthContext): Promise<OilOptionsDto> => {
  const store = await resolveStore(db(), auth);
  const [materials, stocks] = await Promise.all([
    db().material.findMany({
      where: { isReusable: true, active: true },
      include: { baseUnit: true },
      orderBy: { name: 'asc' },
    }),
    db().materialStock.findMany({ where: { storeId: store.id } }),
  ]);
  return {
    materials: materials.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      unit: m.baseUnit.symbol,
      inStock: stocks.find((x) => x.materialId === m.id)?.qty.toFixed() ?? '0',
    })),
    splitMethod: await getSetting('oil.defaultSplitMethod'),
  };
};
