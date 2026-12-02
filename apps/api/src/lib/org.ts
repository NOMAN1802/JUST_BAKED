import type { AuthContext } from '../types/express';
import { AppError } from '../utils/AppError';
import type { Db } from './prisma';

/**
 * The store a stock transaction belongs to (FR-SET-01). Release 1 has one store; the user's branch
 * decides it when several exist.
 */
export const resolveStore = async (c: Db, auth: AuthContext, storeId?: string | null) => {
  const store = storeId
    ? await c.store.findUnique({ where: { id: storeId } })
    : (auth.branchId &&
        (await c.store.findFirst({
          where: { branchId: auth.branchId, active: true },
          orderBy: { createdAt: 'asc' },
        }))) ||
      (await c.store.findFirst({ where: { active: true }, orderBy: { createdAt: 'asc' } }));
  if (!store || !store.active) throw AppError.badRequest('No active store is set up', 'NO_STORE');
  return store;
};

/** The kitchen a new kitchen record (production, oil batch, leftover) belongs to: the user's own, else the branch's first kitchen. */
export const resolveKitchen = async (
  c: Db,
  auth: AuthContext,
  scope: string | null,
  branchId: string,
) => {
  const id = scope ?? auth.kitchenId;
  const kitchen = id
    ? await c.kitchen.findUnique({ where: { id } })
    : await c.kitchen.findFirst({
        where: { branchId, active: true },
        orderBy: { createdAt: 'asc' },
      });
  if (!kitchen || !kitchen.active)
    throw AppError.badRequest('No active kitchen is set up', 'NO_KITCHEN');
  return kitchen;
};
