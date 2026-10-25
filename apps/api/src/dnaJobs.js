import { Worker } from 'node:worker_threads';
let busy = false;
const lastJob = new Map();
export function runDnaJob(paths, userId, contexts) {
  if (busy) return Promise.reject(Object.assign(new Error('DNA_BUSY'), { status: 429 }));
  const now = Date.now();
  if (userId && now - (lastJob.get(userId) || 0) < 30000) return Promise.reject(Object.assign(new Error('DNA_BUSY'), { status: 429 }));
  if (userId) { for (const [id, time] of lastJob) if (now - time > 60000) lastJob.delete(id); lastJob.set(userId, now); }
  return runDnaTask({ paths, contexts });
}
export function runDnaTask(task) {
  if (busy) return Promise.reject(Object.assign(new Error('DNA_BUSY'), { status: 429 }));
  busy = true;
  return new Promise((resolve, reject) => {
    let worker;
    try { worker = new Worker(new URL('./dnaWorker.js', import.meta.url), { workerData: task, resourceLimits: { maxOldGenerationSizeMb: 512 } }); }
    catch (error) { busy = false; reject(error); return; }
    let done = false;
    const finish = (error, result) => {
      if (done) return;
      done = true; clearTimeout(timer);
      worker.terminate().catch(() => {}).finally(() => {
        busy = false;
        if (error) reject(error); else resolve(result);
      });
    };
    const timer = setTimeout(() => finish(Object.assign(new Error('DNA_TIMEOUT'), { status: 504 })), 45000);
    worker.once('message', data => finish(data.error ? Object.assign(new Error(data.error), { status: 422 }) : null, data.result));
    worker.once('error', () => finish(Object.assign(new Error('DNA_WORKER_FAILED'), { status: 500 })));
    worker.once('exit', code => { if (!done) finish(Object.assign(new Error('DNA_WORKER_FAILED'), { status: 500 })); });
  });
}
