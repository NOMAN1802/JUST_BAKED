import { nextMonthStartRun } from '@jb/domain';

/**
 * Background jobs. The API owns the business logic (only its stock module may revalue lots); the
 * worker only decides when to run and calls the API's internal endpoints with WORKER_TOKEN.
 * - month-end-spread  1st of month 00:30 Dhaka  (FR-CST-03, BR-08)   Phase 7
 * - sales-sync        every 60 min + on demand  (FR-SAL-01, SRS 8.1)  Phase 8
 */
export interface JobDefinition {
  name: string;
  /** When the job is next due after `now`. */
  next: (now: Date) => Date;
  /** Also run once at start-up, to catch up on a run missed while the worker was down. */
  catchUp: boolean;
  run: () => Promise<void>;
}

const apiUrl = () => (process.env.API_URL ?? 'http://localhost:5000/api/v1').replace(/\/$/, '');

/** Calls a worker-only API endpoint. */
export const callInternal = async (path: string, body: object = {}) => {
  const token = process.env.WORKER_TOKEN;
  if (!token) throw new Error('WORKER_TOKEN is not set; scheduled jobs are switched off');
  const res = await fetch(`${apiUrl()}/internal/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-worker-token': token },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<unknown>;
};

export const jobs: JobDefinition[] = [
  {
    name: 'month-end-spread',
    next: (now) => nextMonthStartRun(now),
    // Each cost type is spread once per month, so running again is safe.
    catchUp: true,
    run: async () => {
      await callInternal('month-end');
    },
  },
];
