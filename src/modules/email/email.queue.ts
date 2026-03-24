
export { emailWorker, emailQueue, deadLetterQueue } from './email.service';
import { emailQueue as queue, deadLetterQueue as dlq } from './email.service';

export async function getQueueDepth(): Promise<{
  pending: number;
  active: number;
  failed: number;
}> {
  const [mainCounts, dlqCounts] = await Promise.all([
    queue.getJobCounts('waiting', 'active', 'failed', 'delayed'),
    dlq.getJobCounts('waiting'),
  ]);

  return {
    pending: (mainCounts.waiting ?? 0) + (mainCounts.delayed ?? 0),
    active:  mainCounts.active ?? 0,
    failed:  (mainCounts.failed ?? 0) + (dlqCounts.waiting ?? 0),
  };
}