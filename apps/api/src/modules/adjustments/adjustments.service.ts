import {
  adjustmentInputSchema,
  adjustmentListQuerySchema,
  type AdjustmentDto,
  type AdjustmentInput,
  type AdjustmentListQuery,
  type AdjustmentType,
  type RecordStatus,
} from '@jb/contracts';
import type { Prisma } from '@jb/db';
import { dec } from '@jb/domain';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { isoDate, toDate } from '../../lib/dates';
import { pageMeta } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { resolveStore } from '../../lib/org';
import { peopleById, personOf } from '../../lib/people';
import { db, type Db } from '../../lib/prisma';
import {
  assertDateAllowed,
  assertEditable,
  assertNotOwnRecord,
  assertStatus,
} from '../../lib/workflow';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { notifyRoles, notifyUser } from '../notifications/notify';
import { consume, lockStock, receive, replacementCost } from '../stock/stock.service';

const include = {
  reason: true,
  lines: { include: { material: { include: { baseUnit: true } } }, orderBy: { lineNo: 'asc' } },
} satisfies Prisma.AdjustmentInclude;
type AdjustmentRow = Prisma.AdjustmentGetPayload<{ include: typeof include }>;

const LABEL: Record<AdjustmentType, string> = { damage: 'Damage', count: 'Stock count' };
const s = (v: { toFixed(): string } | null) => (v ? v.toFixed() : null);

const toDto = async (c: Db, a: AdjustmentRow): Promise<AdjustmentDto> => {
  const people = await peopleById(c, [a.createdById, a.approvedById, a.rejectedById]);
  return {
    id: a.id,
    number: a.number,
    type: a.type as AdjustmentType,
    date: isoDate(a.date),
    status: a.status as RecordStatus,
    reason: a.reason ? { id: a.reason.id, name: a.reason.name } : null,
    note: a.note,
    lines: a.lines.map((l) => ({
      id: l.id,
      lineNo: l.lineNo,
      material: {
        id: l.material.id,
        code: l.material.code,
        name: l.material.name,
        baseUnit: l.material.baseUnit.symbol,
      },
      qty: l.qty.toFixed(),
      systemQty: s(l.systemQty),
      postedQty: s(l.postedQty),
      postedValue: s(l.postedValue),
      note: l.note,
    })),
    createdBy: personOf(people, a.createdById)!,
    createdAt: a.createdAt.toISOString(),
    submittedAt: a.submittedAt?.toISOString() ?? null,
    approvedBy: personOf(people, a.approvedById),
    approvedAt: a.approvedAt?.toISOString() ?? null,
    rejectedBy: personOf(people, a.rejectedById),
    rejectionReason: a.rejectionReason,
    updatedAt: a.updatedAt.toISOString(),
  };
};

const load = async (c: Db, id: string) => {
  const a = await c.adjustment.findUnique({ where: { id }, include });
  if (!a) throw AppError.notFound('Adjustment');
  return a;
};

const currentQty = async (c: Db, materialId: string, storeId: string) => {
  const row = await c.materialStock.findUnique({
    where: { materialId_storeId: { materialId, storeId } },
  });
  return row ? row.qty.toFixed() : '0';
};

const buildLines = async (
  c: Db,
  input: ReturnType<typeof adjustmentInputSchema.parse>,
  storeId: string,
) => {
  const materials = await c.material.findMany({
    where: { id: { in: input.lines.map((l) => l.materialId) } },
  });
  if (input.reasonId) {
    const reason = await c.adjustmentReason.findUnique({ where: { id: input.reasonId } });
    if (!reason?.active) throw AppError.badRequest('Pick an active reason', 'INVALID_REFERENCE');
    if (reason.appliesTo !== 'both' && reason.appliesTo !== input.type) {
      throw AppError.badRequest(
        `"${reason.name}" is not a ${LABEL[input.type].toLowerCase()} reason`,
        'INVALID_REFERENCE',
      );
    }
  }
  return Promise.all(
    input.lines.map(async (l, i) => {
      const m = materials.find((x) => x.id === l.materialId);
      if (!m) throw AppError.badRequest(`Line ${i + 1}: material not found`, 'INVALID_REFERENCE');
      return {
        lineNo: i + 1,
        materialId: l.materialId,
        qty: l.qty,
        note: l.note ?? null,
        // FR-STK-05: show the variance against the system stock when the count is saved.
        systemQty: input.type === 'count' ? await currentQty(c, l.materialId, storeId) : null,
      };
    }),
  );
};

export const listAdjustments = async (raw: AdjustmentListQuery) => {
  const q = adjustmentListQuerySchema.parse(raw);
  const where: Prisma.AdjustmentWhereInput = {
    ...(q.type ? { type: q.type } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.search ? { number: { contains: q.search, mode: 'insensitive' } } : {}),
  };
  const [rows, total] = await Promise.all([
    db().adjustment.findMany({
      where,
      include,
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
    db().adjustment.count({ where }),
  ]);
  return {
    data: await Promise.all(rows.map((r) => toDto(db(), r))),
    meta: pageMeta(q.page, q.limit, total),
  };
};

export const getAdjustment = async (id: string) => toDto(db(), await load(db(), id));

export const createAdjustment = async (
  raw: AdjustmentInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const input = adjustmentInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    const store = await resolveStore(tx, auth);
    const lines = await buildLines(tx, input, store.id);
    const a = await tx.adjustment.create({
      data: {
        number: await nextNumber(
          tx,
          `adjustment:${input.type}`,
          input.type === 'damage' ? 'DMG-' : 'CNT-',
        ),
        type: input.type,
        date: toDate(input.date),
        branchId: store.branchId,
        storeId: store.id,
        reasonId: input.reasonId ?? null,
        note: input.note ?? null,
        createdById: auth.userId,
        lines: { create: lines },
      },
      include,
    });
    const dto = await toDto(tx, a);
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'adjustment',
      entityId: a.id,
      newValue: dto,
    });
    return dto;
  });
};

export const updateAdjustment = async (
  id: string,
  raw: AdjustmentInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const input = adjustmentInputSchema.parse(raw);
  await assertDateAllowed(input.date, auth);
  return db().$transaction(async (tx) => {
    const before = await load(tx, id);
    assertEditable(before, auth);
    if (before.type !== input.type)
      throw AppError.badRequest('The type of an adjustment cannot change', 'TYPE_LOCKED');
    const lines = await buildLines(tx, input, before.storeId);
    await tx.adjustmentLine.deleteMany({ where: { adjustmentId: id } });
    const a = await tx.adjustment.update({
      where: { id },
      data: {
        status: 'draft',
        date: toDate(input.date),
        reasonId: input.reasonId ?? null,
        note: input.note ?? null,
        lines: { create: lines },
      },
      include,
    });
    const dto = await toDto(tx, a);
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'adjustment',
      entityId: id,
      oldValue: await toDto(tx, before),
      newValue: dto,
    });
    return dto;
  });
};

export const deleteDraftAdjustment = async (id: string, auth: AuthContext, meta: AuditMeta) => {
  await db().$transaction(async (tx) => {
    const a = await load(tx, id);
    assertEditable(a, auth);
    await tx.adjustment.delete({ where: { id } });
    await writeAudit(tx, meta, {
      action: 'delete',
      entity: 'adjustment',
      entityId: id,
      oldValue: await toDto(tx, a),
    });
  });
};

const claim = async (
  tx: Db,
  id: string,
  from: string[],
  data: Prisma.AdjustmentUpdateManyMutationInput,
) => {
  const { count } = await tx.adjustment.updateMany({ where: { id, status: { in: from } }, data });
  if (count !== 1)
    throw AppError.conflict(
      'This record was changed by someone else. Reload and try again.',
      'STALE',
    );
};

export const submitAdjustment = async (id: string, auth: AuthContext, meta: AuditMeta) =>
  db().$transaction(async (tx) => {
    const a = await load(tx, id);
    assertEditable(a, auth);
    await assertDateAllowed(isoDate(a.date), auth);
    await claim(tx, id, ['draft', 'rejected'], { status: 'submitted', submittedAt: new Date() });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'adjustment',
      entityId: id,
      newValue: { status: 'submitted' },
    });
    await notifyRoles(
      tx,
      'approval_requested',
      {
        title: `${LABEL[a.type as AdjustmentType]} ${a.number} needs approval`,
        body: `${a.lines.length} material${a.lines.length === 1 ? '' : 's'}${a.reason ? ` · ${a.reason.name}` : ''}`,
        link: `/stock/${a.type}/${id}`,
        entity: 'adjustment',
        entityId: id,
      },
      { permission: 'stockAdjustments:approve', excludeUserId: auth.userId },
    );
    return toDto(tx, await load(tx, id));
  });

/**
 * On approval: damage leaves stock FIFO (FR-STK-04); a count posts the difference between the
 * counted and the current quantity (FR-STK-05). Approval fails if damage exceeds stock (FR-STK-07).
 */
export const approveAdjustment = async (id: string, auth: AuthContext, meta: AuditMeta) =>
  db().$transaction(
    async (tx) => {
      const a = await load(tx, id);
      assertStatus(a, 'submitted');
      assertNotOwnRecord(a, auth);
      await claim(tx, id, ['submitted'], {
        status: 'approved',
        approvedById: auth.userId,
        approvedAt: new Date(),
      });
      const move = (materialId: string) => ({
        materialId,
        storeId: a.storeId,
        branchId: a.branchId,
        txnId: a.id,
        txnRef: a.number,
        txnDate: a.date,
        userId: auth.userId,
      });
      for (const l of a.lines) {
        let postedQty;
        let postedValue = dec(0);
        if (a.type === 'damage') {
          const out = await consume(tx, {
            ...move(l.materialId),
            txnType: 'damage',
            qty: l.qty.toFixed(),
          });
          postedQty = dec(l.qty.toFixed()).negated();
          postedValue = out.totalCost.negated();
        } else {
          const current = (await lockStock(tx, l.materialId, a.storeId)).qty;
          const variance = dec(l.qty.toFixed()).minus(current);
          if (variance.lt(0)) {
            const out = await consume(tx, {
              ...move(l.materialId),
              txnType: 'adjustment',
              qty: variance.negated(),
            });
            postedValue = out.totalCost.negated();
          } else if (variance.gt(0)) {
            const cost = await replacementCost(tx, l.materialId, a.storeId);
            await receive(tx, {
              ...move(l.materialId),
              txnType: 'adjustment',
              qty: variance,
              unitCost: cost,
              source: 'adjustment',
              sourceId: a.id,
            });
            postedValue = variance.times(cost);
          }
          postedQty = variance;
          await tx.adjustmentLine.update({
            where: { id: l.id },
            data: { systemQty: current.toFixed(3) },
          });
        }
        await tx.adjustmentLine.update({
          where: { id: l.id },
          data: {
            postedQty: postedQty.toFixed(3),
            postedValue: postedValue.toDecimalPlaces(4).toFixed(4),
          },
        });
      }
      await writeAudit(tx, meta, {
        action: 'approve',
        entity: 'adjustment',
        entityId: id,
        newValue: { status: 'approved' },
      });
      await notifyUser(tx, a.createdById, 'approval_result', {
        title: `${LABEL[a.type as AdjustmentType]} ${a.number} approved`,
        body: 'Stock has been updated.',
        link: `/stock/${a.type}/${id}`,
        entity: 'adjustment',
        entityId: id,
      });
      return toDto(tx, await load(tx, id));
    },
    { timeout: 30_000 },
  );

export const rejectAdjustment = async (
  id: string,
  reason: string,
  auth: AuthContext,
  meta: AuditMeta,
) =>
  db().$transaction(async (tx) => {
    const a = await load(tx, id);
    assertStatus(a, 'submitted');
    assertNotOwnRecord(a, auth);
    await claim(tx, id, ['submitted'], {
      status: 'rejected',
      rejectedById: auth.userId,
      rejectedAt: new Date(),
      rejectionReason: reason,
    });
    await writeAudit(tx, meta, {
      action: 'reject',
      entity: 'adjustment',
      entityId: id,
      newValue: { status: 'rejected', reason },
    });
    await notifyUser(tx, a.createdById, 'approval_result', {
      title: `${LABEL[a.type as AdjustmentType]} ${a.number} was rejected`,
      body: reason,
      link: `/stock/${a.type}/${id}`,
      entity: 'adjustment',
      entityId: id,
    });
    return toDto(tx, await load(tx, id));
  });
