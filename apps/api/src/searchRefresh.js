import { setTimeout as sleep } from 'node:timers/promises';
import { getDb } from './db.js';

const CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ADMIN_WAIT_MS = 130000;

export async function scheduleSearchRefresh() {
  const { rows: [job] } = await getDb().query(
    'insert into search_refresh_jobs default values returning id'
  );
  return job.id;
}

export async function refreshSearchIndexAndWait() {
  const id = await scheduleSearchRefresh();
  const deadline = Date.now() + ADMIN_WAIT_MS;
  while (Date.now() < deadline) {
    const { rows: [job] } = await getDb().query(
      'select exists(select 1 from search_refresh_jobs where id = $1) as pending', [id]
    );
    if (!job.pending) return;
    await sleep(250);
  }
  throw new Error('SEARCH_REFRESH_TIMEOUT');
}

function reportScheduleFailure(error) {
  console.error('[search] не удалось поставить обновление в очередь:', error.code || 'SEARCH_SCHEDULE_ERROR');
}

export function searchRefreshAfterChanges(req, res, next) {
  if (CHANGING_METHODS.has(req.method)) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        scheduleSearchRefresh().catch(reportScheduleFailure);
      }
    });
  }
  next();
}

export function refreshSearchIndexOnStart() {
  scheduleSearchRefresh().catch(reportScheduleFailure);
}
