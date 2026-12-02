import type { CostStatus } from '@jb/contracts';
import { D, dec, extraCost, productionCost, type Dec } from '@jb/domain';
import { todayDhaka, toDate } from '../../lib/dates';
import type { Db } from '../../lib/prisma';
import { revalueFinishedLot } from '../stock/finished.service';

/**
 * FR-CST-01/02: re-costs an approved production after its oil share is known (oil batch closed)
 * or material is returned (FR-LFT-05). Percent extra costs follow the new material cost (BR-07);
 * what is still in the output lot is revalued at the new unit cost.
 */
export const recostProduction = async (
  tx: Db,
  productionId: string,
  patch: { materialCost?: Dec; oilCost?: Dec; costStatus?: CostStatus },
  /** userId is null when the scheduled worker re-costs. */
  reason: { ref: string; userId: string | null },
) => {
  const p = await tx.production.findUniqueOrThrow({
    where: { id: productionId },
    include: { extraCosts: true, outputLots: true },
  });
  const materialCost = patch.materialCost ?? dec(p.materialCost.toFixed());
  const oilCost = patch.oilCost ?? dec(p.oilCost.toFixed());
  let extras = new D(0);
  for (const x of p.extraCosts) {
    // A monthly amount already spread at month end keeps its share (BR-08).
    if (x.method === 'monthly_spread') {
      extras = extras.plus(x.amount?.toFixed() ?? '0');
      continue;
    }
    const amount = extraCost({
      method: x.method as 'fixed_per_batch',
      value: x.value.toFixed(),
      batches: p.batches.toFixed(),
      materialCost,
    });
    extras = extras.plus(amount);
    await tx.productionExtraCost.update({
      where: { id: x.id },
      data: { amount: amount.toFixed(2) },
    });
  }
  const cost = productionCost({
    materialCost,
    preparedItemCost: p.preparedItemCost.toFixed(),
    oilCost,
    extraCost: extras,
    actualOutput: p.actualOutput!.toFixed(),
  });
  await tx.production.update({
    where: { id: productionId },
    data: {
      materialCost: materialCost.toFixed(2),
      oilCost: oilCost.toFixed(2),
      extraCost: extras.toFixed(2),
      totalCost: cost.totalCost.toFixed(2),
      unitCost: cost.unitCost.toDecimalPlaces(6).toFixed(6),
      ...(patch.costStatus ? { costStatus: patch.costStatus } : {}),
    },
  });
  const lot = p.outputLots[0];
  if (lot) {
    await revalueFinishedLot(tx, lot.id, cost.unitCost, {
      foodItemId: p.foodItemId,
      storeId: p.storeId,
      branchId: p.branchId,
      txnType: 'cost_adjustment',
      txnId: p.id,
      txnRef: reason.ref,
      txnDate: toDate(todayDhaka()),
      userId: reason.userId,
    });
  }
  return cost;
};
