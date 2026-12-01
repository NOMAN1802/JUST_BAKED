import {
  openingStockInputSchema,
  type OpeningStockDto,
  type OpeningStockInput,
} from '@jb/contracts';
import { writeAudit, type AuditMeta } from '../../lib/audit';
import { isoDate, toDate, todayDhaka } from '../../lib/dates';
import { resolveStore } from '../../lib/org';
import { peopleById, personOf } from '../../lib/people';
import { db } from '../../lib/prisma';
import type { AuthContext } from '../../types/express';
import { AppError } from '../../utils/AppError';
import { receive, restateLot } from './stock.service';

/** FR-STK-01: every active material with its opening entry, and whether opening stock is locked. */
export const getOpeningStock = async (auth: AuthContext): Promise<OpeningStockDto> => {
  const store = await resolveStore(db(), auth);
  const [lock, materials, entries] = await Promise.all([
    db().openingStockLock.findUnique({ where: { storeId: store.id } }),
    db().material.findMany({
      where: { active: true },
      include: { baseUnit: true },
      orderBy: { code: 'asc' },
    }),
    db().openingStock.findMany({ where: { storeId: store.id } }),
  ]);
  const lots = await db().stockLot.findMany({ where: { id: { in: entries.map((e) => e.lotId) } } });
  const people = await peopleById(db(), [lock?.lockedById, ...entries.map((e) => e.enteredById)]);
  return {
    locked: !!lock,
    lockedAt: lock?.lockedAt.toISOString() ?? null,
    lockedBy: personOf(people, lock?.lockedById),
    rows: materials.map((m) => {
      const e = entries.find((x) => x.materialId === m.id);
      const lot = e && lots.find((l) => l.id === e.lotId);
      return {
        material: {
          id: m.id,
          code: m.code,
          name: m.name,
          baseUnit: m.baseUnit.symbol,
          standardPrice: m.standardPrice.toFixed(),
        },
        entry: e
          ? {
              qty: e.qty.toFixed(),
              unitCost: e.unitCost.toFixed(),
              date: isoDate(e.date),
              enteredBy: personOf(people, e.enteredById)!,
              lotTouched: !!lot && !lot.qtyRemaining.equals(lot.qtyIn),
            }
          : null,
      };
    }),
  };
};

/**
 * Enters (or, for the Admin, corrects) the opening stock of one material. It becomes the first
 * price-tagged lot. After locking only the Admin can change it, and must give a reason.
 */
export const setOpeningStock = async (
  materialId: string,
  raw: OpeningStockInput,
  auth: AuthContext,
  meta: AuditMeta,
) => {
  const input = openingStockInputSchema.parse(raw);
  return db().$transaction(async (tx) => {
    const store = await resolveStore(tx, auth);
    const material = await tx.material.findUnique({ where: { id: materialId } });
    if (!material) throw AppError.notFound('Material');
    const locked = await tx.openingStockLock.findUnique({ where: { storeId: store.id } });
    if (locked && !auth.isAdmin)
      throw AppError.forbidden(
        'Opening stock is locked. Only the Admin can change it.',
        'OPENING_LOCKED',
      );
    if (locked && !input.reason)
      throw AppError.badRequest(
        'Give a reason for changing locked opening stock',
        'REASON_REQUIRED',
      );

    const existing = await tx.openingStock.findUnique({
      where: { materialId_storeId: { materialId, storeId: store.id } },
    });
    if (existing && !auth.permissions.has('openingStock:edit') && !auth.isAdmin) {
      throw AppError.forbidden(
        'Opening stock for this material was already entered. Only the Admin can change it.',
        'ALREADY_ENTERED',
      );
    }
    const move = {
      materialId,
      storeId: store.id,
      branchId: store.branchId,
      txnType: 'opening' as const,
      txnRef: 'OPENING',
      txnDate: existing?.date ?? toDate(todayDhaka()),
      userId: auth.userId,
    };

    if (existing) {
      await restateLot(tx, existing.lotId, input.qty, input.unitCost, {
        ...move,
        txnId: existing.id,
      });
      const row = await tx.openingStock.update({
        where: { id: existing.id },
        data: { qty: input.qty, unitCost: input.unitCost },
      });
      await writeAudit(tx, meta, {
        action: 'update',
        entity: 'opening_stock',
        entityId: row.id,
        oldValue: {
          material: material.code,
          qty: existing.qty.toFixed(),
          unitCost: existing.unitCost.toFixed(),
        },
        newValue: {
          material: material.code,
          qty: input.qty,
          unitCost: input.unitCost,
          reason: input.reason ?? null,
        },
      });
      return row;
    }

    const id = crypto.randomUUID();
    const lot = await receive(tx, {
      ...move,
      txnId: id,
      qty: input.qty,
      unitCost: input.unitCost,
      source: 'opening',
      sourceId: id,
    });
    const row = await tx.openingStock.create({
      data: {
        id,
        materialId,
        storeId: store.id,
        qty: input.qty,
        unitCost: input.unitCost,
        lotId: lot.id,
        date: move.txnDate,
        enteredById: auth.userId,
      },
    });
    await writeAudit(tx, meta, {
      action: 'create',
      entity: 'opening_stock',
      entityId: row.id,
      newValue: {
        material: material.code,
        qty: input.qty,
        unitCost: input.unitCost,
        lotNo: lot.lotNo,
      },
    });
    return row;
  });
};

export const lockOpeningStock = async (auth: AuthContext, meta: AuditMeta) => {
  const store = await resolveStore(db(), auth);
  await db().$transaction(async (tx) => {
    if (await tx.openingStockLock.findUnique({ where: { storeId: store.id } })) return;
    await tx.openingStockLock.create({ data: { storeId: store.id, lockedById: auth.userId } });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'opening_stock',
      entityId: store.id,
      newValue: { locked: true },
    });
  });
};

export const unlockOpeningStock = async (reason: string, auth: AuthContext, meta: AuditMeta) => {
  const store = await resolveStore(db(), auth);
  await db().$transaction(async (tx) => {
    await tx.openingStockLock.deleteMany({ where: { storeId: store.id } });
    await writeAudit(tx, meta, {
      action: 'update',
      entity: 'opening_stock',
      entityId: store.id,
      newValue: { locked: false, reason },
    });
  });
};
