import { encodeGenotype } from './dnaInput.js';
export { encodeGenotype };
export const RECORD_SIZE = 6;
export const GENOTYPE_VERSION = 2;
export function isHalfIdentical(a, b) {
  if (!a || !b) return false;
  const a1 = Math.floor(a / 8), a2 = a % 8, b1 = Math.floor(b / 8), b2 = b % 8;
  return a1 === b1 || a1 === b2 || a2 === b1 || a2 === b2;
}
export function recordsToBuffer(records) {
  const buf = Buffer.alloc(records.length * RECORD_SIZE);
  records.forEach((r, i) => {
    buf.writeUInt8(r.chr, i * RECORD_SIZE);
    buf.writeUInt32LE(r.pos, i * RECORD_SIZE + 1);
    buf.writeUInt8(r.code, i * RECORD_SIZE + 5);
  });
  return buf;
}
