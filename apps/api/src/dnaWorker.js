import { parentPort, workerData } from 'node:worker_threads';
import { readDnaBytes } from './dnaMemoryInput.js';
import { readEncryptedFile } from './dnaVault.js';
import { recordsToBuffer } from './dnaGenotypes.js';
import { buildProtectedGenotypeStore, readProtectedGenotypeStore } from './dnaProtectedGenotypes.js';
import { compareGenotypeStores } from './dnaMatcher.js';
import { isGeneticMapAvailable } from './geneticMap.js';

async function readSource(filePath, context, collect = true) {
  const bytes = await readEncryptedFile(filePath, { ...context, kind: 'raw' });
  try { return await readDnaBytes(bytes, { collect }); } finally { bytes.fill(0); }
}
export async function inspectProtectedDna(filePath, context) {
  const { records, sampleY, ...stats } = await readSource(filePath, context, false);
  const status = !stats.totalSnps ? 'UNRECOGNIZED' : !stats.yCalled ? 'NO_Y_DATA' : stats.yCalled < 100 ? 'Y_TOO_SPARSE' : 'Y_READY';
  return { ...stats, status };
}
export async function calculateDnaPair(paths, contexts) {
  if (!isGeneticMapAvailable()) throw new Error('GENETIC_MAP_UNAVAILABLE');
  if (!Array.isArray(contexts) || contexts.length !== 2) throw new Error('DNA_CONTEXT_REQUIRED');
  const a = await readSource(paths[0], contexts[0]);
  const chromosomeSpans = {};
  for (const r of a.records) chromosomeSpans[r.chr] = Math.max(chromosomeSpans[r.chr] || 0, r.pos);
  const aBuffer = recordsToBuffer(a.records); a.records = [];
  let bBuffer;
  try {
    const b = await readSource(paths[1], contexts[1]);
    if (!a.genomeBuild || !b.genomeBuild) throw new Error('UNKNOWN_BUILD');
    if (a.genomeBuild !== b.genomeBuild) throw new Error('BUILD_MISMATCH');
    if (a.genomeBuild !== '37') throw new Error('UNSUPPORTED_BUILD');
    for (const r of b.records) chromosomeSpans[r.chr] = Math.max(chromosomeSpans[r.chr] || 0, r.pos);
    bBuffer = recordsToBuffer(b.records); b.records = [];
    if (!aBuffer.length || !bBuffer.length) throw new Error('NO_AUTOSOMAL_DATA');
    const result = compareGenotypeStores(aBuffer, bBuffer);
    const quality = item => ({ genomeBuild: item.genomeBuild, totalSnps: item.totalSnps, noCalls: item.noCalls, duplicates: item.duplicates, conflicts: item.conflicts, malformed: item.malformed });
    return { ...result, chromosomeSpans, genomeBuild: '37', method: 'HIR_CANDIDATES_V2', quality: [quality(a), quality(b)] };
  } finally { aBuffer.fill(0); bBuffer?.fill(0); }
}
if (parentPort) {
  const calculate = async () => {
    if (workerData.task === 'inspect') return inspectProtectedDna(workerData.path, workerData.context);
    if (workerData.task === 'build') return buildProtectedGenotypeStore(workerData.rawPath, workerData.outPath, workerData.context);
    if (workerData.task === 'compareStores') {
      if (!isGeneticMapAvailable()) throw new Error('GENETIC_MAP_UNAVAILABLE');
      const a = await readProtectedGenotypeStore(workerData.paths[0], workerData.contexts[0]);
      let b;
      try {
        b = await readProtectedGenotypeStore(workerData.paths[1], workerData.contexts[1]);
        if (a.metadata.errorCode || b.metadata.errorCode) throw new Error('UNSUPPORTED_BUILD');
        return compareGenotypeStores(a.buffer, b.buffer);
      } finally { a.clear(); b?.clear(); }
    }
    return calculateDnaPair(workerData.paths, workerData.contexts);
  };
  calculate().then(result => parentPort.postMessage({ result })).catch(e => {
    const safe = /^[A-Z][A-Z0-9_]+$/.test(e.message) ? e.message : 'DNA_SOURCE_UNREADABLE';
    parentPort.postMessage({ error: safe });
  });
}
