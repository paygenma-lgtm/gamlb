// Тип загруженного документа определяется по первым байтам файла, а не по mimetype
// от браузера (этап 4, пункт 1). Запуск: node --test apps/api/tests/document-type.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import { ALLOWED_DOCUMENT_TYPES, detectDocumentType, detectFileType, sha256File } from '../src/documentType.js';

const bytes = (...parts) => Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
const pad = (buf, n = 64) => Buffer.concat([buf, Buffer.alloc(Math.max(0, n - buf.length))]);

const JPEG = pad(bytes([0xff, 0xd8, 0xff, 0xe0]));
const PNG = pad(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const GIF87 = pad(bytes('GIF87a'));
const GIF89 = pad(bytes('GIF89a'));
const WEBP = pad(bytes('RIFF', [0x24, 0, 0, 0], 'WEBPVP8 '));
const WAVE = pad(bytes('RIFF', [0x24, 0, 0, 0], 'WAVEfmt '));
const PDF = pad(bytes('%PDF-1.7\n'));
const heic = (brand) => pad(bytes([0, 0, 0, 0x18], 'ftyp', brand, [0, 0, 0, 0], brand));

test('допустимые типы: тот же список, что был в genealogy.js', () => {
  assert.deepEqual([...ALLOWED_DOCUMENT_TYPES].sort(), [
    'application/pdf', 'image/gif', 'image/heic', 'image/jpeg', 'image/png', 'image/webp'
  ]);
});

test('форматы распознаются по первым байтам', () => {
  assert.equal(detectDocumentType(JPEG), 'image/jpeg');
  assert.equal(detectDocumentType(PNG), 'image/png');
  assert.equal(detectDocumentType(GIF87), 'image/gif');
  assert.equal(detectDocumentType(GIF89), 'image/gif');
  assert.equal(detectDocumentType(WEBP), 'image/webp');
  assert.equal(detectDocumentType(PDF), 'application/pdf');
});

test('HEIC: бренды heic, heix, mif1 и другие из семейства', () => {
  for (const brand of ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']) {
    assert.equal(detectDocumentType(heic(brand)), 'image/heic', brand);
  }
  assert.equal(detectDocumentType(heic('mp42')), null, 'mp4 — не изображение HEIC');
});

test('чужое содержимое отклоняется, даже если снаружи похоже на допустимое', () => {
  assert.equal(detectDocumentType(WAVE), null, 'RIFF, но не WEBP');
  assert.equal(detectDocumentType(pad(bytes([0x50, 0x4b, 0x03, 0x04]))), null, 'zip');
  assert.equal(detectDocumentType(pad(bytes('MZ'))), null, 'exe');
  assert.equal(detectDocumentType(pad(bytes('<html><script>alert(1)</script>'))), null, 'html');
  assert.equal(detectDocumentType(pad(bytes('это просто текст'))), null, 'текст');
});

test('слишком короткий или пустой файл — не распознаётся, без исключения', () => {
  assert.equal(detectDocumentType(Buffer.alloc(0)), null);
  assert.equal(detectDocumentType(bytes([0xff, 0xd8])), null);
  assert.equal(detectDocumentType(bytes('RIFF')), null);
  assert.equal(detectDocumentType(undefined), null);
});

test('detectFileType читает только начало файла на диске', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-doctype-'));
  try {
    const png = path.join(dir, 'a.bin');
    await fs.writeFile(png, Buffer.concat([PNG, Buffer.alloc(1024 * 1024, 1)]));
    assert.equal(await detectFileType(png), 'image/png');
    const txt = path.join(dir, 'b.png');
    await fs.writeFile(txt, 'просто текст с расширением png');
    assert.equal(await detectFileType(txt), null);
    assert.equal(await detectFileType(path.join(dir, 'нет-такого')), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('sha256File: хеш совпадает с хешем содержимого, пустой файл тоже считается', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-sha-'));
  try {
    const big = Buffer.alloc(3 * 1024 * 1024 + 5, 9);
    await fs.writeFile(path.join(dir, 'big'), big);
    await fs.writeFile(path.join(dir, 'empty'), '');
    const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
    assert.equal(await sha256File(path.join(dir, 'big')), sha(big));
    assert.equal(await sha256File(path.join(dir, 'empty')), sha(Buffer.alloc(0)));
    await assert.rejects(() => sha256File(path.join(dir, 'нет-такого')), { code: 'ENOENT' });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
