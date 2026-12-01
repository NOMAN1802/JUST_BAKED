/** Record statuses from SRS section 6. */
export const RECORD_STATUS = {
  draft: 'draft',
  submitted: 'submitted',
  approved: 'approved',
  rejected: 'rejected',
  reversed: 'reversed',
  open: 'open',
  closed: 'closed',
  locked: 'locked',
  saved: 'saved',
} as const;
export type RecordStatus = (typeof RECORD_STATUS)[keyof typeof RECORD_STATUS];

export const COST_STATUS = { provisional: 'provisional', final: 'final' } as const;
export type CostStatus = (typeof COST_STATUS)[keyof typeof COST_STATUS];

export const ALERT_STATUS = { active: 'active', resolved: 'resolved' } as const;
export type AlertStatus = (typeof ALERT_STATUS)[keyof typeof ALERT_STATUS];

export const IMPORT_RUN_STATUS = {
  running: 'running',
  completed: 'completed',
  completedWithErrors: 'completed_with_errors',
  failed: 'failed',
} as const;
export type ImportRunStatus = (typeof IMPORT_RUN_STATUS)[keyof typeof IMPORT_RUN_STATUS];
