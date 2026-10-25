import { readDnaBytes } from './dnaMemoryInput.js';
import { readEncryptedFile, writeEncryptedFile } from './dnaVault.js';
import { recordsToBuffer, GENOTYPE_VERSION, RECORD_SIZE } from './dnaGenotypes.js';
const MAX_METADATA = 16384;
export async function readProtectedGenotypeStore(filePath, context) {
  const bytes = await readEncryptedFile(filePath, { ...context, kind: 'genotypes' });
  try {
    if (bytes.length < 4) throw Error('INVALID_GENOTYPE_STORE');
    const length = bytes.readUInt32BE(0);
    if (length > MAX_METADATA || 4 + length > bytes.length) throw Error('INVALID_GENOTYPE_STORE');
    const metadata = JSON.parse(bytes.subarray(4, 4 + length).toString('utf8'));
    const buffer = bytes.subarray(4 + length);
    if (metadata.rawFileDocumentId !== context.documentId || metadata.version !== GENOTYPE_VERSION ||
        !Number.isInteger(metadata.snpCount) || metadata.snpCount < 0 || buffer.length % RECORD_SIZE ||
        (!metadata.errorCode && metadata.snpCount !== buffer.length / RECORD_SIZE)) throw Error('INVALID_GENOTYPE_STORE');
    return { metadata, buffer, clear() { bytes.fill(0); } };
  } catch {
    bytes.fill(0); throw Object.assign(new Error('INVALID_GENOTYPE_STORE'), { status: 422 });
  }
}
export async function buildProtectedGenotypeStore(rawPath, outPath, context) {
  const raw = await readEncryptedFile(rawPath, { ...context, kind: 'raw' });
  let parsed;
  try { parsed = await readDnaBytes(raw, { collect: true }); } finally { raw.fill(0); }
  const { records, sampleY, ...stats } = parsed;
  const report = { ...stats, rawFileDocumentId: context.documentId, snpCount: records.length,
    chromosomes: new Set(records.map(r => r.chr)).size, version: GENOTYPE_VERSION };
  if (stats.genomeBuild !== '37') report.errorCode = stats.genomeBuild ? 'UNSUPPORTED_BUILD' : 'UNKNOWN_BUILD';
  const normalized = report.errorCode ? Buffer.alloc(0) : recordsToBuffer(records);
  records.length = 0;
  const json = Buffer.from(JSON.stringify(report));
  if (json.length > MAX_METADATA) throw Error('INVALID_GENOTYPE_STORE');
  const bytes = Buffer.alloc(4 + json.length + normalized.length);
  bytes.writeUInt32BE(json.length); json.copy(bytes, 4); normalized.copy(bytes, 4 + json.length);
  try { await writeEncryptedFile(outPath, bytes, { ...context, kind: 'genotypes' }); }
  finally { normalized.fill(0); bytes.fill(0); }
  return report;
}
