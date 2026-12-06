// Тип загруженного документа по содержимому файла, а не по mimetype от браузера
// (этап 4, пункт 1). Браузер присылает тип по расширению имени или не присылает вовсе,
// поэтому переименованный файл или `application/octet-stream` обманывали прежний фильтр.
//
// Решение владельца 17.10.2026 для архива администратора действует так же и здесь:
// тип для хранения и отдачи берётся из содержимого (образец — `adminFiles.js`).

import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';

export const ALLOWED_DOCUMENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'application/pdf'
]);

// Сколько байт файла читается для определения типа.
const HEAD_BYTES = 32;

// Бренды контейнера ISO BMFF (байты 8–11 после `ftyp`), по которым файл считается HEIC/HEIF.
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']);

const ascii = (head, from, to) => Buffer.from(head.subarray(from, to)).toString('latin1');

/**
 * Тип по первым байтам или null, если содержимое не из списка допустимых.
 * Не бросает исключений на коротких и пустых данных.
 *
 * @param {Uint8Array | Buffer | undefined} head начало файла (достаточно HEAD_BYTES байт)
 * @returns {string | null}
 */
export function detectDocumentType(head) {
  if (!head || typeof head.length !== 'number') return null;
  const bytes = head;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6))) return 'image/gif';
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (bytes.length >= 5 && ascii(bytes, 0, 5) === '%PDF-') return 'application/pdf';
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === 'ftyp' && HEIC_BRANDS.has(ascii(bytes, 8, 12))) return 'image/heic';
  return null;
}

/**
 * Тип файла на диске: читается только начало файла. Нет файла или он не читается — null.
 *
 * @param {string} filePath
 * @returns {Promise<string | null>}
 */
export async function detectFileType(filePath) {
  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const buffer = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, HEAD_BYTES, 0);
    return detectDocumentType(buffer.subarray(0, bytesRead));
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => {});
  }
}

/**
 * SHA-256 файла в нижнем регистре (64 символа hex). Читается потоком: файл до 25 МБ
 * целиком в память не загружается.
 *
 * @param {string} filePath
 * @returns {Promise<string>}
 */
export function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    createReadStream(filePath)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}
