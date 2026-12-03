import type { Request, RequestHandler } from 'express';
import {
  canSeeReportCategory,
  type Action,
  type Module,
  type PermissionKey,
  type ReportCategory,
} from '@jb/contracts';
import { AppError } from '../utils/AppError';

/** Server-side permission check on every protected route (NFR-05). Use after `authenticate`. */
export const authorize =
  (module: Module, action: Action): RequestHandler =>
  (req, _res, next) => {
    const auth = req.auth;
    if (!auth) throw AppError.unauthorized();
    if (!auth.isAdmin && !auth.permissions.has(`${module}:${action}`)) {
      throw AppError.forbidden();
    }
    next();
  };

/**
 * FR-USR-04: the kitchen a request is limited to, or null for users who see every kitchen.
 * Modules with kitchen data filter and validate with this.
 */
export const kitchenScope = (req: Request): string | null => {
  const auth = req.auth;
  if (!auth) throw AppError.unauthorized();
  if (!auth.restrictToOwnKitchen) return null;
  if (!auth.kitchenId) throw AppError.forbidden('Your account is not linked to a kitchen');
  return auth.kitchenId;
};

/** FR-USR-04: the query string with kitchenId forced to the user's own kitchen when restricted. */
export const kitchenScopedQuery = (req: Request): Record<string, unknown> => {
  const kitchenId = kitchenScope(req);
  return kitchenId ? { ...req.query, kitchenId } : { ...req.query };
};

/**
 * SRS 4.12: a screen that shows a report category (Costing) is open to the same roles as the
 * reports of that category. Includes the `reports:view` check.
 */
export const authorizeReportCategory =
  (category: ReportCategory): RequestHandler =>
  (req, _res, next) => {
    const auth = req.auth;
    if (!auth) throw AppError.unauthorized();
    const viewer = {
      isAdmin: auth.isAdmin,
      roleCode: auth.roleCode,
      has: (p: PermissionKey) => auth.permissions.has(p),
    };
    if (!canSeeReportCategory(viewer, category)) throw AppError.forbidden();
    next();
  };

/** Passes when the user holds any one of the permissions (e.g. stock views for buyers and counters). */
export const authorizeAny =
  (...keys: `${Module}:${Action}`[]): RequestHandler =>
  (req, _res, next) => {
    const auth = req.auth;
    if (!auth) throw AppError.unauthorized();
    if (!auth.isAdmin && !keys.some((k) => auth.permissions.has(k))) throw AppError.forbidden();
    next();
  };
