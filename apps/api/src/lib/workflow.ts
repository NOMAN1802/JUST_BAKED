/**
 * The shared approval workflow (SRS 6): draft → submitted → approved | rejected; rejected records
 * go back to draft when edited. Stock changes only on approval.
 */
import type { AuthContext } from '../types/express';
import { AppError } from '../utils/AppError';
import { daysAgo, todayDhaka } from './dates';
import { getSetting } from './settings';

export interface WorkflowRecord {
  status: string;
  createdById: string;
}

/** Only the creator (or the Admin) edits a draft; submitted records are read-only. */
export const assertEditable = (r: WorkflowRecord, auth: AuthContext) => {
  if (r.status !== 'draft' && r.status !== 'rejected') {
    throw AppError.conflict(
      `This record is ${r.status} and can no longer be changed`,
      'NOT_EDITABLE',
    );
  }
  if (r.createdById !== auth.userId && !auth.isAdmin) {
    throw AppError.forbidden('Only the person who created this draft can change it');
  }
};

export const assertStatus = (r: WorkflowRecord, ...allowed: string[]) => {
  if (!allowed.includes(r.status)) {
    throw AppError.conflict(`This record is ${r.status}`, 'WRONG_STATUS');
  }
};

/** Approver and creator must be different users, except for the Admin (SRS 6). */
export const assertNotOwnRecord = (r: WorkflowRecord, auth: AuthContext) => {
  if (r.createdById === auth.userId && !auth.isAdmin) {
    throw AppError.forbidden(
      'You cannot approve or reject your own entry. Ask another approver.',
      'OWN_RECORD',
    );
  }
};

/** BR-15: no future dates; dates older than the limit need the Admin. */
export const assertDateAllowed = async (iso: string, auth: AuthContext) => {
  const age = daysAgo(iso);
  if (age < 0)
    throw AppError.badRequest(`The date cannot be after today (${todayDhaka()})`, 'FUTURE_DATE');
  const max = await getSetting('transaction.maxBackdateDays');
  if (age > max && !auth.isAdmin) {
    throw AppError.badRequest(`Dates more than ${max} days back need the Admin`, 'BACKDATE_LIMIT');
  }
};
