import { jobs, type JobDefinition } from './jobs';

/** Checks every few minutes whether a job is due; months are too long for one setTimeout. */
const TICK_MS = 5 * 60 * 1000;

const run = async (job: JobDefinition) => {
  const started = Date.now();
  try {
    await job.run();
    console.info(`[worker] ${job.name} done in ${Date.now() - started} ms`);
  } catch (e) {
    console.error(`[worker] ${job.name} failed: ${(e as Error).message}`);
  }
};

if (!process.env.WORKER_TOKEN) {
  console.warn('[worker] WORKER_TOKEN is not set: scheduled jobs are switched off');
}

const due = new Map(jobs.map((j) => [j.name, j.next(new Date())]));
console.info(
  `[worker] started with ${jobs.length} job(s): ${jobs
    .map((j) => `${j.name} next at ${due.get(j.name)!.toISOString()}`)
    .join(', ')}`,
);

if (process.env.WORKER_TOKEN) for (const j of jobs.filter((x) => x.catchUp)) void run(j);

const timer = setInterval(() => {
  if (!process.env.WORKER_TOKEN) return;
  const now = new Date();
  for (const j of jobs) {
    if (now >= due.get(j.name)!) {
      due.set(j.name, j.next(now));
      void run(j);
    }
  }
}, TICK_MS);

const shutdown = () => {
  clearInterval(timer);
  console.info('[worker] stopped');
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
