import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { createDnaVault } from '../src/dnaVault.js';
import { createTransitProvider } from '../src/dnaKeyProvider.js';

const context = { documentId: 'document-1', ownerId: 'owner-1', kind: 'raw' };
const plain = Buffer.from('# synthetic test data only\nrs1\t1\t1000\tAG\n');

function memoryProvider() {
  const kek = randomBytes(32);
  const issued = [];
  return {
    issued,
    async generateDataKey() {
      const plaintext = randomBytes(32), iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', kek, iv);
      const encrypted = Buffer.concat([iv, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
      issued.push(plaintext);
      return { plaintext, wrappedKey: encrypted.toString('base64') };
    },
    async unwrapDataKey(wrapped) {
      const bytes = Buffer.from(wrapped, 'base64');
      const decipher = createDecipheriv('aes-256-gcm', kek, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(bytes.length - 16));
      return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
    },
    dispose() { kek.fill(0); issued.forEach(b => b.fill(0)); }
  };
}
async function fixture(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'gamlb-dna-vault-test-'));
  const provider = memoryProvider(), vault = createDnaVault({ provider });
  t.after(async () => { provider.dispose(); await fsp.rm(dir, { recursive: true, force: true }); });
  return { dir, file: path.join(dir, 'raw.enc'), provider, vault };
}
function header(bytes) {
  const length = bytes.readUInt32BE(9);
  return { length, data: JSON.parse(bytes.subarray(13, 13 + length).toString('utf8')) };
}
function rewriteHeader(bytes, alter) {
  const old = header(bytes); alter(old.data);
  const encoded = Buffer.from(JSON.stringify(old.data));
  const prefix = Buffer.from(bytes.subarray(0, 13)); prefix.writeUInt32BE(encoded.length, 9);
  return Buffer.concat([prefix, encoded, bytes.subarray(13 + old.length)]);
}

test('encrypted raw roundtrip: no plaintext on disk; key buffers cleared; no staging files remain', async t => {
  const { file, dir, vault, provider } = await fixture(t);
  const result = await vault.writeEncryptedFile(file, plain, context);
  assert.equal(result.plaintextLength, plain.length);
  const disk = await fsp.readFile(file);
  assert.equal(disk.includes(plain), false);
  assert.equal(await vault.isEncryptedFile(file), true);
  assert.deepEqual(await vault.readEncryptedFile(file, context), plain);
  assert(provider.issued.every(b => b.every(v => v === 0)));
  assert.deepEqual(await fsp.readdir(dir), ['raw.enc']);
});

test('genotypes and empty buffers roundtrip; each object has a fresh DEK and IV', async t => {
  const { file, dir, vault } = await fixture(t);
  const second = path.join(dir, 'second.enc');
  await vault.writeEncryptedFile(file, plain, context);
  await vault.writeEncryptedFile(second, plain, context);
  const a = header(await fsp.readFile(file)).data, b = header(await fsp.readFile(second)).data;
  assert.notEqual(a.iv, b.iv); assert.notEqual(a.wrappedKey, b.wrappedKey);
  const empty = path.join(dir, 'empty.enc'), ctx = { ...context, kind: 'genotypes' };
  await vault.writeEncryptedFile(empty, Buffer.alloc(0), ctx);
  assert.equal((await vault.readEncryptedFile(empty, ctx)).length, 0);
  await assert.rejects(vault.readEncryptedFile(file, ctx), /DNA_VAULT_INVALID/);
});

test('wrong owner, document, and kind are refused before unwrapping', async t => {
  const { file, vault } = await fixture(t);
  await vault.writeEncryptedFile(file, plain, context);
  for (const ctx of [{ ...context, ownerId: 'other' }, { ...context, documentId: 'other' }, { ...context, kind: 'genotypes' }]) {
    await assert.rejects(vault.readEncryptedFile(file, ctx), /DNA_VAULT_INVALID/);
  }
});

test('tampered ciphertext, tag, IV, authenticated header and truncation release no plaintext', async t => {
  const { file, dir, vault } = await fixture(t);
  await vault.writeEncryptedFile(file, plain, context);
  const original = await fsp.readFile(file);
  const start = 13 + header(original).length;
  const payload = Buffer.from(original); payload[start] ^= 1;
  const tag = Buffer.from(original); tag[tag.length - 1] ^= 1;
  const iv = rewriteHeader(original, h => { h.iv = Buffer.alloc(12, 7).toString('base64'); });
  const bound = rewriteHeader(original, h => { h.ownerId = 'owner-2'; });
  for (const [i, bytes] of [payload, tag, iv, original.subarray(0, -1)].entries()) {
    const changed = path.join(dir, 'corrupt-' + i); await fsp.writeFile(changed, bytes);
    await assert.rejects(vault.readEncryptedFile(changed, context), /DNA_VAULT_INVALID/);
  }
  const changed = path.join(dir, 'bound'); await fsp.writeFile(changed, bound);
  await assert.rejects(vault.readEncryptedFile(changed, { ...context, ownerId: 'owner-2' }), /DNA_VAULT_INVALID/);
});

test('wrong wrapping key fails closed with sanitized KMS error', async t => {
  const { file, vault } = await fixture(t);
  await vault.writeEncryptedFile(file, plain, context);
  const wrong = memoryProvider(); t.after(() => wrong.dispose());
  await assert.rejects(createDnaVault({ provider: wrong }).readEncryptedFile(file, context),
    e => e.message === 'DNA_KMS_UNAVAILABLE' && e.status === 503);
});

test('missing/failing provider never creates plaintext and existing destination remains unchanged', async t => {
  const { file, vault } = await fixture(t);
  await assert.rejects(createDnaVault().writeEncryptedFile(file, plain, context), /DNA_KMS_UNAVAILABLE/);
  await assert.rejects(fsp.stat(file), { code: 'ENOENT' });
  const broken = createDnaVault({ provider: { async generateDataKey() { throw new Error('SECRET'); }, async unwrapDataKey() {} } });
  await assert.rejects(broken.writeEncryptedFile(file, plain, context), e => e.message === 'DNA_KMS_UNAVAILABLE' && !e.message.includes('SECRET'));
  await assert.rejects(fsp.stat(file), { code: 'ENOENT' });
  await vault.writeEncryptedFile(file, plain, context);
  const original = await fsp.readFile(file);
  await assert.rejects(vault.writeEncryptedFile(file, Buffer.from('replacement'), context), /DNA_VAULT_EXISTS/);
  assert.deepEqual(await fsp.readFile(file), original);
});

test('strict contexts, oversized input/file, invalid envelopes and missing paths are bounded', async t => {
  const { file, vault } = await fixture(t);
  await assert.rejects(vault.writeEncryptedFile(file, plain, { ...context, unexpected: true }), /DNA_VAULT_CONTEXT/);
  await assert.rejects(vault.writeEncryptedFile(file, Buffer.alloc(12 * 1024 * 1024 + 1), { ...context, kind: 'genotypes' }), /DNA_FILE_TOO_LARGE/);
  assert.equal(await vault.isEncryptedFile(file), false);
  const handle = await fsp.open(file, 'w');
  await handle.truncate(51 * 1024 * 1024); await handle.close();
  await assert.rejects(vault.readEncryptedFile(file, context), /DNA_VAULT_INVALID/);
  await fsp.writeFile(file, plain);
  assert.equal(await vault.isEncryptedFile(file), false);
  await assert.rejects(vault.readEncryptedFile(file, context), /DNA_VAULT_INVALID/);
});

test('Transit policy disallows missing config, URL secrets, redirects and non-test HTTP', async t => {
  const { dir } = await fixture(t);
  const tokenFile = path.join(dir, 'token'); await fsp.writeFile(tokenFile, 'synthetic-token');
  for (const options of [
    {}, { url: 'http://127.0.0.1:1', tokenFile, allowLocalHttp: true, nodeEnv: 'production' },
    { url: 'http://example.org', tokenFile, allowLocalHttp: true, nodeEnv: 'test' },
    { url: 'https://secret@example.org', tokenFile }, { url: 'https://example.org?token=secret', tokenFile }
  ]) assert.throws(() => createTransitProvider(options), /DNA_KMS_UNAVAILABLE/);
  const redirect = createTransitProvider({ url: 'https://kms.example', tokenFile,
    fetchImpl: async (url, options) => { assert.equal(options.redirect, 'error'); return new Response('', { status: 307 }); } });
  await assert.rejects(redirect.generateDataKey(), e => e.message === 'DNA_KMS_UNAVAILABLE' && e.status === 503);
});

test('Transit request contract, token-file preflight, body limit and sanitized provider errors', async t => {
  const { dir } = await fixture(t);
  const tokenFile = path.join(dir, 'token'); await fsp.writeFile(tokenFile, 'synthetic-token\n');
  const key = randomBytes(32); t.after(() => key.fill(0));
  const calls = [];
  const provider = createTransitProvider({ url: 'http://127.0.0.1:9000', tokenFile, nodeEnv: 'test', allowLocalHttp: true,
    fetchImpl: async (url, options) => {
      calls.push(url.pathname); assert.equal(options.headers['X-Vault-Token'], 'synthetic-token');
      assert.equal(options.redirect, 'error'); assert(options.signal);
      const body = JSON.parse(options.body);
      if (url.pathname.includes('/datakey/plaintext/')) assert.equal(body.bits, 256);
      else assert.equal(body.ciphertext, 'vault:v1:YWJj');
      return Response.json({ data: { plaintext: key.toString('base64'), ciphertext: 'vault:v1:YWJj' } });
    } });
  await provider.assertConfigured();
  const generated = await provider.generateDataKey(); assert.deepEqual(generated.plaintext, key); generated.plaintext.fill(0);
  const decoded = await provider.unwrapDataKey(generated.wrappedKey); assert.deepEqual(decoded, key); decoded.fill(0);
  assert.deepEqual(calls, ['/v1/transit/datakey/plaintext/gamlb-dna', '/v1/transit/decrypt/gamlb-dna']);
  const huge = createTransitProvider({ url: 'https://kms.example', tokenFile,
    fetchImpl: async () => new Response('x'.repeat(17000)) });
  await assert.rejects(huge.generateDataKey(), /DNA_KMS_UNAVAILABLE/);
  await fsp.unlink(tokenFile);
  await assert.rejects(provider.assertConfigured(), e => e.message === 'DNA_KMS_UNAVAILABLE' && e.status === 503);
});

