import fsp from 'node:fs/promises';
const TIMEOUT_MS = 10000, MAX_RESPONSE = 16384;
const failure = () => Object.assign(new Error('DNA_KMS_UNAVAILABLE'), { status: 503 });

function decodeKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(value)) throw failure();
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) { key.fill(0); throw failure(); }
  return key;
}

async function readToken(tokenFile) {
  let handle, bytes;
  try {
    handle = await fsp.open(tokenFile, 'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > 8192) throw failure();
    bytes = Buffer.alloc(stat.size);
    const read = await handle.read(bytes, 0, bytes.length, 0);
    if (read.bytesRead !== bytes.length) throw failure();
    const token = bytes.toString('utf8').trim();
    if (!token || /[\r\n\x00-\x20\x7f]/.test(token) || token.length > 8192) throw failure();
    return token;
  } catch { throw failure(); }
  finally { bytes?.fill(0); await handle?.close().catch(() => {}); }
}

export function createTransitProvider({ url, tokenFile, keyName = 'gamlb-dna',
  allowLocalHttp = false, nodeEnv = process.env.NODE_ENV, fetchImpl = globalThis.fetch } = {}) {
  let endpoint;
  try {
    endpoint = new URL(url);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
    const localHttp = nodeEnv === 'test' && allowLocalHttp === true && local;
    if ((endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && localHttp)) ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      typeof tokenFile !== 'string' || !tokenFile || !/^[a-zA-Z0-9_-]{1,128}$/.test(keyName) ||
      typeof fetchImpl !== 'function') throw failure();
    endpoint.pathname = endpoint.pathname.replace(/\/+$/, '') + '/';
  } catch { throw failure(); }
  async function request(action, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response;
    try {
      const token = await readToken(tokenFile);
      response = await fetchImpl(new URL('v1/transit/' + action + '/' + keyName, endpoint), {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Vault-Token': token }, body: JSON.stringify(body)
      });
      if (!response.ok || response.status !== 200 || !response.body) throw failure();
      const declared = response.headers.get('content-length');
      if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_RESPONSE)) throw failure();
      const chunks = [];
      let count = 0;
      for await (const chunk of response.body) {
        count += chunk.length;
        if (count > MAX_RESPONSE) throw failure();
        chunks.push(Buffer.from(chunk));
      }
      const bytes = Buffer.concat(chunks);
      try {
        const data = JSON.parse(bytes.toString('utf8'));
        if (!data || !data.data || typeof data.data !== 'object') throw failure();
        return data.data;
      } finally { bytes.fill(0); chunks.forEach(c => c.fill(0)); }
    } catch { throw failure(); }
    finally {
      clearTimeout(timer); controller.abort();
      try { if (response?.body && !response.body.locked) await response.body.cancel(); } catch { /* consumed */ }
    }
  }
  return Object.freeze({
    async assertConfigured() { await readToken(tokenFile); },
    async generateDataKey() {
      const data = await request('datakey/plaintext', { bits: 256 });
      let key;
      try {
        key = decodeKey(data.plaintext);
        if (typeof data.ciphertext !== 'string' || !/^vault:v[1-9]\d*:[A-Za-z0-9+/=]+$/.test(data.ciphertext) || data.ciphertext.length > 8192) throw failure();
        return { plaintext: key, wrappedKey: data.ciphertext };
      } catch { key?.fill(0); throw failure(); }
      finally { delete data.plaintext; }
    },
    async unwrapDataKey(wrappedKey) {
      if (typeof wrappedKey !== 'string' || !/^vault:v[1-9]\d*:[A-Za-z0-9+/=]+$/.test(wrappedKey) || wrappedKey.length > 8192) throw failure();
      const data = await request('decrypt', { ciphertext: wrappedKey });
      try { return decodeKey(data.plaintext); } finally { delete data.plaintext; }
    }
  });
}
export function runtimeTransitProvider() {
  return createTransitProvider({
    url: process.env.DNA_KMS_URL, tokenFile: process.env.DNA_KMS_TOKEN_FILE,
    keyName: process.env.DNA_KMS_KEY_NAME || 'gamlb-dna',
    allowLocalHttp: process.env.DNA_KMS_ALLOW_LOCAL_HTTP === '1'
  });
}
export async function assertDnaKeyProviderConfigured() {
  await runtimeTransitProvider().assertConfigured();
}

