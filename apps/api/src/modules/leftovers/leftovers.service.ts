import {
  leftoverInputSchema,
  leftoverListQuerySchema,
  type LeftoverDto,
  type LeftoverEffect,
  type LeftoverInput,
  type LeftoverListQuery,
  type LeftoverOptionsDto,
  type LeftoverSummaryDto,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { DomainError, dec, estimateFifoCost, leftoverNeedsApproval } from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { isoDate, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { resolveKitchen, resolveStore } from '../../lib/org';
import { peopleById, personOf } from '../../lib/people';
import { db, type Db } from '../../lib/prisma';
import { getSetting } from '../../lib/settings';
import { assertDateAllowed, assertNotOwnRecord, assertStatus } from '../../lib/workflow';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { notifyRoles, notifyUser } from '../notifications/notify';
import { foodItemRef } from '../recipes/recipes.service';
import { consumeFinished, lockFinished, receiveFinished } from '../stock/finished.service';

const item = { include: { section: true, unit: true } } as const;
const include = {
  kitchen: true,
  foodItem: item,
  action: true,
  convertToItem: item,
} satisfies Prisma.LeftoverInclude;
type Row = Prisma.LeftoverGetPayload<{ include: typeof include }>;

const toDto = async (c: Db, l: Row): Promise<LeftoverDto> => {
  const people = await peopleById(c, [l.createdById, l.approvedById, l.rejectedById]);
  return {
    id: l.id,
    number: l.number,
    date: isoDate(l.date),
    kitchen: { id: l.kitchen.id, name: l.kitchen.name },
    foodItem: foodItemRef(l.foodItem),
    qty: l.qty.toFixed(),
    action: { id: l.action.id, name: l.action.name, effect: l.effect as LeftoverEffect },
    convertTo:
      l.convertToItem && l.convertQty
        ? { item: foodItemRef(l.convertToItem), qty: l.convertQty.toFixed() }
        : null,
    note: l.note,
    status: l.status as LeftoverDto['status'],
    cost: l.cost.toFixed(2),
    posted: l.postedAt !== null,
    createdBy: personOf(people, l.createdById)!,
    createdAt: l.createdAt.toISOString(),
    approvedBy: personOf(people, l.approvedById),
    approvedAt: l.approvedAt?.toISOString() ?? null,
    rejectedBy: personOf(people, l.rejectedById),
    rejectionReason: l.rejectionReason,
  };
};

const load = async (c: Db, id: string, kitchenId: string | null) => {
  const l = await c.leftover.findUnique({ where: { id }, include });
  if (!l || (kitchenId && l.kitchenId !== kitchenId)) throw AppError.notFound('Leftover');
  return l;
};

/** What the leftover is worth at today's FIFO finished-lot cost; refuses more than is in stock. */
const valueAtCost = async (
  tx: Db,
  foodItemId: string,
  storeId: string,
  qty: string,
  name: string,
  unit: string,
) => {
  const stock = await lockFinished(tx, foodItemId, storeId);
  if (stock.qty.lt(qty))
    throw new DomainError(
      'INSUFFICIENT_STOCK',
      `Only ${stock.qty.toString()} ${unit} of ${name} is in finished stock`,
      { available: stock.qty.toString(), requested: qty },
    );
  const lots = await tx.finishedLot.findMany({
    where: { foodItemId, storeId, qtyRemaining: { gt: 0 } },
    orderBy: [{ producedDate: 'asc' }, { createdAt: 'asc' }],
  });
  return estimateFifoCost(
    lots.map((l) => ({
      id: l.id,
      lotNo: l.lotNo,
      receivedDate: l.producedDate.toISOString(),
      qtyRemaining: l.qtyRemaining.toFixed(),
      unitCost: l.unitCost.toFixed(),
    })),
    qty,
    null,
  ).cost;
};

/** FR-LFT-03/04: takes the food out of finished stock at cost; a conversion adds the new item. */
const post = async (tx: Db, l: Row, userId: string) => {
  const m = {
    storeId: l.storeId,
    branchId: l.branchId,
    txnId: l.id,
    txnRef: l.number,
    txnDate: l.date,
    userId,
  };
  const txnType =
    l.effect === 'convert_to_item' ? 'conversion' : (l.effect as 'waste' | 'staff_meal');
  const taken = await consumeFinished(tx, {
    ...m,
    foodItemId: l.foodItemId,
    txnType,
    qty: l.qty.toFixed(),
  });
  if (l.effect === 'convert_to_item') {
    await receiveFinished(tx, {
      ...m,
      foodItemId: l.convertToItemId!,
      txnType: 'conversion',
      qty: l.convertQty!.toFixed(),
      unitCost: taken.totalCost.dividedBy(l.convertQty!.toFixed()).toDecimalPlaces(6),
      kitchenId: l.kitchenId,
      productionId: null,
      source: 'conversion',
    });
  }
  await tx.leftover.update({
    where: { id: l.id },
    data: { cost: taken.totalCost.toFixed(2), postedAt: new Date() },
  });
};

export const listLeftovers = async (raw: LeftoverListQuery, kitchenId: string | null) => {
  const q = leftoverListQuerySchema.parse(raw);
  const where: Prisma.LeftoverWhereInput = {
    ...(kitchenId ? { kitchenId } : {}),
    ...(q.effect ? { effect: q.effect } : {}),
    ...(q.status ? { status: q.status } : {}),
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
            { foodItem: { name: { contains: q.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    db().leftover.findMany({
      where,
      include,
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().leftover.count({ where }),
  ]);
  return {
    data: await Promise.all(rows.map((r) => toDto(db(), r))),
    meta: pageMeta(q.page, q.limit, total),
  };
};

export const getLeftover = async (id: string, kitchenId: string | null) =>
  toDto(db(), await load(db(), id, kitchenId));

/** FR-LFT-04 / BR-11 / AT-11: cost per effect for a period; waste and staff meal are not COGS. */
export const leftoverSummary = async (
  from: string | undefined,
  to: string | undefined,
  kitchenId: string | null,
): Promise<LeftoverSummaryDto> => {
  const rows = await db().leftover.groupBy({
    by: ['effect'],
    where: {
      status: { in: ['saved', 'approved'] },
      ...(kitchenId ? { kitchenId } : {}),
      ...(from || to
        ? { date: { ...(from ? { gte: toDate(from) } : {}), ...(to ? { lte: toDate(to) } : {}) } }
        : {}),
    },
    _count: true,
    _sum: { cost: true },
  });
  return {
    from: from ?? null,
    to: to ?? null,
    rows: rows.map((r) => ({
      effect: r.effect as LeftoverEffect,
      count: r._count,
      cost: (r._sum.cost ?? dec(0)).toFixed(2),
    })),
  };
};

/**
 * FR-LFT-01..04, 06: records a leftover. "Keep" moves nothing; other actions take stock out at once,
 * unless the value is above the set limit, in which case they wait for the Manager.
 */
export const createLeftover = async (
  raw: LeftoverInput,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) => {
  const input = leftoverInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(
    async (tx) => {
      const store = await resolveStore(tx, auth);
      const kitchen = await resolveKitchen(tx, auth, scope, store.branchId);
      const food = await tx.foodItem.findUnique({
        where: { id: input.foodItemId },
        include: { unit: true },
      });
      if (!food) throw AppError.badRequest('Food item not found', 'INVALID_REFERENCE');
      const action = await tx.leftoverAction.findUnique({ where: { id: input.actionId } });
      if (!action || !action.active)
        throw AppError.badRequest('Pick an active leftover action', 'INVALID_REFERENCE');
      const effect = action.effect as LeftoverEffect;
      if (effect === 'convert_to_item') {
        if (!input.convertToItemId || !input.convertQty || !dec(input.convertQty).gt(0))
          throw AppError.badRequest('Say which item it becomes and how much', 'CONVERT_TARGET');
        const target = await tx.foodItem.findUnique({ where: { id: input.convertToItemId } });
        if (!target || !target.active || !target.isPrepared || target.id === food.id)
          throw AppError.badRequest(
            'It can only become another active prepared item',
            'CONVERT_TARGET',
          );
      }
      const cost = await valueAtCost(tx, food.id, store.id, input.qty, food.name, food.unit.symbol);
      const limit = await getSetting('leftover.approvalValue');
      const status =
        effect !== 'keep_in_stock' && leftoverNeedsApproval(cost, limit) ? 'submitted' : 'saved';
      const created = await tx.leftover.create({
        data: {
          number: await nextNumber(tx, 'leftover', 'LFT-'),
          date: toDate(input.date),
          branchId: store.branchId,
          storeId: store.id,
          kitchenId: kitchen.id,
          foodItemId: food.id,
          qty: input.qty,
          actionId: action.id,
          effect,
          convertToItemId: effect === 'convert_to_item' ? input.convertToItemId! : null,
          convertQty: effect === 'convert_to_item' ? input.convertQty : null,
          note: input.note ?? null,
          status,
          cost: cost.toFixed(2),
          createdById: auth.userId,
        },
        include,
      });
      if (status === 'saved' && effect !== 'keep_in_stock') await post(tx, created, auth.userId);
      if (status === 'submitted')
        await notifyRoles(
          tx,
          'approval_requested',
          {
            title: `Leftover ${created.number} needs approval`,
            body: `${food.name} · ${input.qty} ${food.unit.symbol} · ${action.name} · ৳${cost.toFixed(2)}`,
            link: `/leftovers/${created.id}`,
            entity: 'leftover',
            entityId: created.id,
          },
          { permission: 'leftovers:approve', excludeUserId: auth.userId },
        );
      const dto = await toDto(tx, await load(tx, created.id, null));
      await writeAudit(tx, meta, {
        action: 'create',
        entity: 'leftover',
        entityId: created.id,
        newValue: dto,
      });
      return dto;
    },
    { timeout: 30_000 },
  );
};

export const decideLeftover = async (
  id: string,
  approve: boolean,
  reason: string | null,
  auth: AuthContext,
  scope: string | null,
  meta: AuditMeta,
) =>
  db().$transaction(
    async (tx) => {
      const l = await load(tx, id, scope);
      assertStatus(l, 'submitted');
      assertNotOwnRecord(l, auth);
      const { count } = await tx.leftover.updateMany({
        where: { id, status: 'submitted' },
        data: approve
          ? { status: 'approved', approvedById: auth.userId, approvedAt: new Date() }
          : {
              status: 'rejected',
              rejectedById: auth.userId,
              rejectedAt: new Date(),
              rejectionReason: reason,
            },
      });
      if (count !== 1)
        throw AppError.conflict(
          'This leftover was changed by someone else. Reload and try again.',
          'STALE',
        );
      if (approve) await post(tx, l, auth.userId);
      await writeAudit(tx, meta, {
        action: approve ? 'approve' : 'reject',
        entity: 'leftover',
        entityId: id,
        newValue: { status: approve ? 'approved' : 'rejected', reason },
      });
      await notifyUser(tx, l.createdById, 'approval_result', {
        title: `Leftover ${l.number} ${approve ? 'approved' : 'rejected'}`,
        body: approve ? 'Finished stock has been updated.' : (reason ?? ''),
        link: `/leftovers/${id}`,
        entity: 'leftover',
        entityId: id,
      });
      return toDto(tx, await load(tx, id, null));
    },
    { timeout: 30_000 },
  );

/** Leftover actions, items in finished stock and prepared items, for the kitchen screen. */
export const leftoverOptions = async (auth: AuthContext): Promise<LeftoverOptionsDto> => {
  const store = await resolveStore(db(), auth);
  const [actions, stocks, prepared, limit] = await Promise.all([
    db().leftoverAction.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    db().finishedStock.findMany({
      where: { storeId: store.id, qty: { gt: 0 } },
      include: { foodItem: { include: { section: true, unit: true } } },
    }),
    db().foodItem.findMany({
      where: { isPrepared: true, active: true },
      include: { section: true, unit: true },
      orderBy: { name: 'asc' },
    }),
    getSetting('leftover.approvalValue'),
  ]);
  return {
    actions: actions.map((a) => ({ id: a.id, name: a.name, effect: a.effect as LeftoverEffect })),
    items: stocks
      .map((x) => ({ ...foodItemRef(x.foodItem), inStock: x.qty.toFixed() }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    preparedItems: prepared.map(foodItemRef),
    approvalValue: Number(limit),
  };
};
