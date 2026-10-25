import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const indexPath = path.join(root, 'apps', 'web', 'index.html');
const expectedIndexHash = 'f20963c0bcab5de448dc44cef3fe121c51dd0656a0b5fd7fd91612eb710f2c17';
const slices = [
  { file: 'apps/web/index-split/styles.css', firstLine: 26, lastLine: 1359 },
  { file: 'apps/web/index-split/header-mount.js', firstLine: 1367, lastLine: 1378 },
  { file: 'apps/web/index-split/main.js', firstLine: 1596, lastLine: 5219 },
  { file: 'apps/web/index-split/profile-dropdown.js', firstLine: 5223, lastLine: 5251 }
];

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function sliceLines(bytes, firstLine, lastLine) {
  let line = 1;
  let start = 0;
  while (line < firstLine) {
    const lf = bytes.indexOf(0x0a, start);
    assert.notEqual(lf, -1, `missing start for line ${firstLine}`);
    start = lf + 1;
    line += 1;
  }

  let end = start;
  while (line <= lastLine) {
    const lf = bytes.indexOf(0x0a, end);
    if (lf === -1) {
      end = bytes.length;
      line += 1;
      break;
    }
    end = lf + 1;
    line += 1;
  }
  assert.equal(line, lastLine + 1, `incomplete source slice through line ${lastLine}`);
  return bytes.subarray(start, end);
}

test('index.html remains the approved byte-for-byte source', async () => {
  const source = await readFile(indexPath);
  let lfCount = 0;
  for (const byte of source) {
    if (byte === 0x0a) lfCount += 1;
  }

  assert.equal(source.length, 306302);
  assert.equal(lfCount, 5254);
  assert.equal(sha256(source), expectedIndexHash);
});

for (const slice of slices) {
  test(`${slice.file} matches its raw index.html line slice`, async () => {
    const source = await readFile(indexPath);
    const expected = sliceLines(source, slice.firstLine, slice.lastLine);
    const actual = await readFile(path.join(root, ...slice.file.split('/')));

    assert.deepEqual(actual, expected);
    assert.equal(sha256(actual), sha256(expected));
  });
}
