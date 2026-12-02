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

  items.sort((p, q) => p.submittedAt.localeCompare(q.submittedAt));
  ok(res, items);
});
