import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { runtimeTransitProvider } from './dnaKeyProvider.js';

const MAGIC = Buffer.from('GAMLBDNA1', 'ascii');
const PREFIX = MAGIC.length + 4, TAG_SIZE = 16, MAX_HEADER = 12288;
const LIMITS = Object.freeze({ raw: 50 * 1024 * 1024, genotypes: 12 * 1024 * 1024 });
const failure = (code = 'DNA_VAULT_INVALID', status = 422) => Object.assign(new Error(code), { status });

function binding(context) {
  if (!context || Object.getPrototypeOf(context) !== Object.prototype ||
    Object.keys(context).sort().join(',') !== 'documentId,kind,ownerId' ||
    !Object.hasOwn(LIMITS, context.kind) ||
    typeof context.documentId !== 'string' || typeof context.ownerId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(context.documentId) ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(context.ownerId)) throw failure('DNA_VAULT_CONTEXT', 400);
  return { documentId: context.documentId, ownerId: context.ownerId, kind: context.kind };
}
function validWrapped(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 8192 && !/[\x00-\x1f\x7f]/.test(value);
}
async function atomicWrite(filePath, bytes) {
  // Staging and published files contain ciphertext only. A hard link publishes exclusively.
  const temp = path.join(path.dirname(filePath), '.' + path.basename(filePath) + '.' + randomBytes(12).toString('hex') + '.tmp');
  let handle;
  try {
    handle = await fsp.open(temp, 'wx', 0o600);
    await handle.writeFile(bytes);
    await handle.sync();
    await handle.close(); handle = null;
    await fsp.link(temp, filePath);
  } catch (error) {
    if (error.code === 'EEXIST') throw failure('DNA_VAULT_EXISTS', 409);
    throw failure('DNA_VAULT_IO', 503);
  } finally {
    await handle?.close().catch(() => {});
    await fsp.unlink(temp).catch(() => {});
  }
}
export function createDnaVault({ provider } = {}) {
  function requireProvider() {
    if (!provider || typeof provider.generateDataKey !== 'function' || typeof provider.unwrapDataKey !== 'function') throw failure('DNA_KMS_UNAVAILABLE', 503);
    return provider;
  }
  return Object.freeze({
    async writeEncryptedFile(filePath, bytes, context) {
      const ctx = binding(context);
      if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) throw failure('DNA_VAULT_INPUT', 400);
      if (bytes.byteLength > LIMITS[ctx.kind]) throw failure('DNA_FILE_TOO_LARGE', 413);
      let key;
      try {
        let generated;
        try { generated = await requireProvider().generateDataKey(); } catch { throw failure('DNA_KMS_UNAVAILABLE', 503); }
        key = generated?.plaintext;
        if (!Buffer.isBuffer(key) || key.length !== 32 || !validWrapped(generated?.wrappedKey)) throw failure('DNA_KMS_UNAVAILABLE', 503);
        const iv = randomBytes(12);
        const header = Buffer.from(JSON.stringify({ version: 1, algorithm: 'AES-256-GCM', ...ctx,
          wrappedKey: generated.wrappedKey, iv: iv.toString('base64'), plaintextLength: bytes.byteLength }), 'utf8');
        if (header.length > MAX_HEADER) throw failure();
        const prefix = Buffer.alloc(PREFIX);
        MAGIC.copy(prefix); prefix.writeUInt32BE(header.length, MAGIC.length);
        const aad = Buffer.concat([prefix, header]);
        const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_SIZE });
        cipher.setAAD(aad);
        const encrypted = Buffer.concat([aad, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
        await atomicWrite(filePath, encrypted);
        return { version: 1, plaintextLength: bytes.byteLength, encryptedLength: encrypted.length };
      } finally { if (Buffer.isBuffer(key)) key.fill(0); }
    },
    async readEncryptedFile(filePath, context) {
      const ctx = binding(context);
      requireProvider();
      let handle, key, partial, tail;
      try {
        handle = await fsp.open(filePath, 'r');
        const stat = await handle.stat(), size = stat.size;
        if (!stat.isFile() || size < PREFIX + TAG_SIZE || size > PREFIX + MAX_HEADER + LIMITS[ctx.kind] + TAG_SIZE) throw failure();
        const bytes = Buffer.alloc(size);
        let at = 0;
        while (at < size) {
          const read = await handle.read(bytes, at, size - at, at);
          if (!read.bytesRead) throw failure();
          at += read.bytesRead;
        }
        if (!bytes.subarray(0, MAGIC.length).equals(MAGIC)) throw failure();
        const headerLength = bytes.readUInt32BE(MAGIC.length);
        if (!headerLength || headerLength > MAX_HEADER || PREFIX + headerLength + TAG_SIZE > size) throw failure();
        const header = JSON.parse(bytes.subarray(PREFIX, PREFIX + headerLength).toString('utf8'));
        const fields = ['algorithm', 'documentId', 'iv', 'kind', 'ownerId', 'plaintextLength', 'version', 'wrappedKey'];
        if (!header || Object.keys(header).sort().join(',') !== fields.join(',') ||
          header.version !== 1 || header.algorithm !== 'AES-256-GCM' ||
          header.documentId !== ctx.documentId || header.ownerId !== ctx.ownerId || header.kind !== ctx.kind ||
          !Number.isSafeInteger(header.plaintextLength) || header.plaintextLength < 0 ||
          header.plaintextLength > LIMITS[ctx.kind] || header.plaintextLength !== size - PREFIX - headerLength - TAG_SIZE ||
          typeof header.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(header.iv) || !validWrapped(header.wrappedKey)) throw failure();
        const iv = Buffer.from(header.iv, 'base64');
        if (iv.length !== 12 || iv.toString('base64') !== header.iv) throw failure();
        try { key = await provider.unwrapDataKey(header.wrappedKey); } catch { throw failure('DNA_KMS_UNAVAILABLE', 503); }
        if (!Buffer.isBuffer(key) || key.length !== 32) throw failure('DNA_KMS_UNAVAILABLE', 503);
        const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_SIZE });
        decipher.setAAD(bytes.subarray(0, PREFIX + headerLength));
        decipher.setAuthTag(bytes.subarray(size - TAG_SIZE));
        partial = decipher.update(bytes.subarray(PREFIX + headerLength, size - TAG_SIZE));
        tail = decipher.final(); // Never release partial plaintext before authentication succeeds.
        return Buffer.concat([partial, tail]);
      } catch (error) {
        if (error.message === 'DNA_KMS_UNAVAILABLE') throw error;
        throw failure();
      } finally {
        if (Buffer.isBuffer(key)) key.fill(0);
        partial?.fill(0); tail?.fill(0);
        await handle?.close().catch(() => {});
      }
    },
    async isEncryptedFile(filePath) {
      let handle;
      try {
        handle = await fsp.open(filePath, 'r');
        const bytes = Buffer.alloc(MAGIC.length);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        return bytesRead === MAGIC.length && bytes.equals(MAGIC);
      } catch { return false; }
      finally { await handle?.close().catch(() => {}); }
    }
  });
}
const runtimeVault = () => createDnaVault({ provider: runtimeTransitProvider() });
export async function writeEncryptedFile(...args) { return runtimeVault().writeEncryptedFile(...args); }
export async function readEncryptedFile(...args) { return runtimeVault().readEncryptedFile(...args); }
export async function isEncryptedFile(...args) { return createDnaVault().isEncryptedFile(...args); }

