import { Router } from 'express';
import type { ApprovalItem } from '@jb/contracts';
import { isoDate } from '../../lib/dates';
import { ok } from '../../lib/http';
import { peopleById, personOf } from '../../lib/people';
import { db } from '../../lib/prisma';

/** FR-DSH-04: everything waiting for the current user's approval, oldest first. */
export const approvalsRouter = Router();

approvalsRouter.get('/', async (req, res) => {
  const a = req.auth!;
  const can = (p: `${string}:approve`) => a.isAdmin || a.permissions.has(p as never);
  const items: (ApprovalItem & { own: boolean })[] = [];

  if (can('purchases:approve')) {
    const purchases = await db().purchase.findMany({
      where: { status: 'submitted' },
      include: { supplier: true, lines: { select: { priceFlag: true } } },
      orderBy: { submittedAt: 'asc' },
    });
    const people = await peopleById(
      db(),
      purchases.map((p) => p.createdById),
    );
    for (const p of purchases) {
      items.push({
        kind: 'purchase',
        id: p.id,
        number: p.number,
        date: isoDate(p.date),
        submittedAt: p.submittedAt!.toISOString(),
        createdBy: personOf(people, p.createdById)!,
        summary: `${p.supplier.name} · ${p.lines.length} item${p.lines.length === 1 ? '' : 's'}`,
        amount: p.total.toFixed(2),
        flags: p.lines.filter((l) => l.priceFlag).length,
        link: `/purchases/${p.id}`,
        own: p.createdById === a.userId,
      });
    }
  }

  if (can('stockAdjustments:approve')) {
    const adjustments = await db().adjustment.findMany({
      where: { status: 'submitted' },
      include: { reason: true, _count: { select: { lines: true } } },
      orderBy: { submittedAt: 'asc' },
    });
    const people = await peopleById(
      db(),
      adjustments.map((x) => x.createdById),
    );
    for (const x of adjustments) {
      items.push({
        kind: x.type as 'damage' | 'count',
        id: x.id,
        number: x.number,
        date: isoDate(x.date),
        submittedAt: x.submittedAt!.toISOString(),
        createdBy: personOf(people, x.createdById)!,
        summary: `${x._count.lines} material${x._count.lines === 1 ? '' : 's'}${x.reason ? ` · ${x.reason.name}` : ''}`,
        amount: null,
        flags: 0,
        link: `/stock/${x.type}/${x.id}`,
        own: x.createdById === a.userId,
      });
    }
  }

  if (can('production:approve')) {
    const productions = await db().production.findMany({
      where: {
        status: 'submitted',
        ...(a.restrictToOwnKitchen ? { kitchenId: a.kitchenId ?? '' } : {}),
      },
      include: { foodItem: { include: { unit: true } }, kitchen: true },
      orderBy: { submittedAt: 'asc' },
    });
    const people = await peopleById(
      db(),
      productions.map((x) => x.createdById),
    );
    for (const x of productions) {
      items.push({
        kind: 'production',
        id: x.id,
        number: x.number,
        date: isoDate(x.date),
        submittedAt: x.submittedAt!.toISOString(),
        createdBy: personOf(people, x.createdById)!,
        summary: `${x.foodItem.name} · ${x.actualOutput?.toFixed() ?? '?'} ${x.foodItem.unit.symbol} · ${x.kitchen.name}`,
        amount: null,
        flags: 0,
        link: `/production/${x.id}`,
        own: x.createdById === a.userId,
      });
    }
  }

  const ownKitchen = a.restrictToOwnKitchen ? { kitchenId: a.kitchenId ?? '' } : {};
  if (can('oilBatches:approve')) {
    const batches = await db().oilBatch.findMany({
      where: {
        ...ownKitchen,
        OR: [
          { status: { in: ['submitted', 'closing'] } },
          { issues: { some: { status: 'pending', kind: 'top_up' } } },
        ],
      },
      include: { material: { include: { baseUnit: true } }, kitchen: true, issues: true },
    });
    const people = await peopleById(db(), [
      ...batches.map((b) => b.createdById),
      ...batches.map((b) => b.closeRequestedById),
      ...batches.flatMap((b) => b.issues.map((i) => i.createdById)),
    ]);
    for (const b of batches) {
      const unit = b.material.baseUnit.symbol;
      const base = {
        id: b.id,
        number: b.number,
        date: isoDate(b.date),
        amount: null,
        flags: 0,
        link: `/oil-batches/${b.id}`,
      };
      if (b.status === 'submitted') {
        const open = b.issues.find((i) => i.kind === 'open');
        items.push({
          ...base,
          kind: 'oil_batch',
          submittedAt: b.submittedAt!.toISOString(),
          createdBy: personOf(people, b.createdById)!,
          summary: `Open: ${b.material.name} · ${open?.qty.toFixed() ?? '?'} ${unit} · ${b.kitchen.name}`,
          own: b.createdById === a.userId,
        });
      }
      if (b.status === 'closing') {
        items.push({
          ...base,
          kind: 'oil_close',
          submittedAt: b.closeRequestedAt!.toISOString(),
          createdBy: personOf(people, b.closeRequestedById)!,
          summary: `Discard ${b.remainingQty?.toFixed() ?? '?'} ${unit} of ${b.material.name}${b.discardReason ? ` · ${b.discardReason}` : ''}`,
          own: b.closeRequestedById === a.userId,
        });
      }
      for (const i of b.issues.filter((x) => x.kind === 'top_up' && x.status === 'pending')) {
        items.push({
          ...base,
          kind: 'oil_top_up',
          submittedAt: i.createdAt.toISOString(),
          createdBy: personOf(people, i.createdById)!,
          summary: `Top-up: ${i.qty.toFixed()} ${unit} of ${b.material.name} · ${b.kitchen.name}`,
          own: i.createdById === a.userId,
        });
      }
    }
  }

  if (can('leftovers:approve')) {
    const leftovers = await db().leftover.findMany({
      where: { status: 'submitted', ...ownKitchen },
      include: { foodItem: { include: { unit: true } }, action: true },
      orderBy: { createdAt: 'asc' },
    });
    const people = await peopleById(
      db(),
      leftovers.map((x) => x.createdById),
    );
    for (const x of leftovers) {
      items.push({
        kind: 'leftover',
        id: x.id,
        number: x.number,
        date: isoDate(x.date),
        submittedAt: x.createdAt.toISOString(),
        createdBy: personOf(people, x.createdById)!,
        summary: `${x.foodItem.name} · ${x.qty.toFixed()} ${x.foodItem.unit.symbol} · ${x.action.name}`,
        amount: x.cost.toFixed(2),
        flags: 0,
        link: `/leftovers/${x.id}`,
        own: x.createdById === a.userId,
      });
    }
  }

  items.sort((p, q) => p.submittedAt.localeCompare(q.submittedAt));
  ok(res, items);
});
