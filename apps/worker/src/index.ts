import { jobs } from './jobs';

console.info(`[worker] started with ${jobs.length} registered job(s)`);

// Keep the process alive until job scheduling (pg-boss) is added.
const keepAlive = setInterval(() => undefined, 1 << 30);

const shutdown = () => {
  clearInterval(keepAlive);
  console.info('[worker] stopped');
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
