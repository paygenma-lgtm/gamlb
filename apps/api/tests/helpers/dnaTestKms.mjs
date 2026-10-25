// Test double only: real AES key wrapping, synthetic in-memory KEK, no production service.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
export async function startDnaTestKms() {
  const master = crypto.randomBytes(32), token = crypto.randomBytes(24).toString('hex');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-test-kms-'));
  const tokenFile = path.join(dir, 'token');
  await fs.writeFile(tokenFile, token, { mode: 0o600 });
  let available = true, calls = 0;
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (!available || req.headers['x-vault-token'] !== token) { res.writeHead(503).end('{"errors":["unavailable"]}'); return; }
    try {
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>16384)throw Error('limit');chunks.push(chunk)}
      const body=JSON.parse(Buffer.concat(chunks).toString()||'{}');
      calls++;
      if(req.url==='/v1/transit/datakey/plaintext/gamlb-dna'){
        const key=crypto.randomBytes(32),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',master,iv);
        const encrypted=Buffer.concat([cipher.update(key),cipher.final()]);
        const wrapped='vault:v1:'+Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
        res.end(JSON.stringify({data:{plaintext:key.toString('base64'),ciphertext:wrapped}}));key.fill(0);
      }else if(req.url==='/v1/transit/decrypt/gamlb-dna'){
        const bytes=Buffer.from(String(body.ciphertext).replace(/^vault:v1:/,''),'base64');
        const decipher=crypto.createDecipheriv('aes-256-gcm',master,bytes.subarray(0,12));
        decipher.setAuthTag(bytes.subarray(12,28));
        const key=Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]);
        res.end(JSON.stringify({data:{plaintext:key.toString('base64')}}));key.fill(0);
      }else res.writeHead(404).end('{"errors":["unknown path"]}');
    }catch{res.writeHead(400).end('{"errors":["invalid"]}')}
  });
  server.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const previous = {};
  const settings = { NODE_ENV:'test', DNA_KMS_ALLOW_LOCAL_HTTP:'1', DNA_KMS_URL:'http://127.0.0.1:'+server.address().port, DNA_KMS_TOKEN_FILE:tokenFile, DNA_KMS_KEY_NAME:'gamlb-dna' };
  for(const [name,value] of Object.entries(settings)){previous[name]=process.env[name];process.env[name]=value}
  return {
    get calls(){return calls}, setAvailable(value){available=value},
    async close(){
      for(const [name,value]of Object.entries(previous)){if(value===undefined)delete process.env[name];else process.env[name]=value}
      server.closeAllConnections();await new Promise(resolve=>server.close(resolve));master.fill(0);
      if(path.dirname(path.resolve(dir))!==path.resolve(os.tmpdir())||!path.basename(dir).startsWith('gamlb-test-kms-'))throw Error('UNSAFE_TEST_PATH');
      await fs.rm(dir,{recursive:true,force:true});
    }
  };
}
