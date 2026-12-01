/**
 * Background jobs. pg-boss is added when the first job is built.
 * - sales-sync        every 60 min + on demand  (FR-SAL-01, SRS 8.1)   Phase 8
 * - month-end-spread  1st of month 00:30        (FR-CST-03, BR-08)     Phase 7
 * - oil-batch-reminder daily                    (FR-OIL-07)            Phase 6
 */
export interface JobDefinition {
  name: string;
  schedule: string;
  run: () => Promise<void>;
}

export const jobs: JobDefinition[] = [];
