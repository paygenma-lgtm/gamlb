// Страна по IP из локального файла DB-IP IP to Country Lite (решение владельца D50,
// вариант А: адрес не покидает сервер). Лицензия CC BY 4.0 — в разделе админки стоит
// подпись «IP Geolocation by DB-IP» со ссылкой.
//
// Файл (CSV или CSV.GZ: начало,конец,код страны) лежит в отдельной папке только для
// чтения, путь — переменная GEOIP_CSV. Загружается в фоне после старта сервера; пока
// файла нет или он не загружен, страна не определяется (null), вход не ждёт и не
// ломается. Диапазоны хранятся в типизированных массивах, поиск — двоичный, без
// сторонних библиотек.

import { createReadStream } from 'node:fs';
import net from 'node:net';
import readline from 'node:readline';
import zlib from 'node:zlib';

/**
 * Адрес в единой записи: «::ffff:1.2.3.4» → «1.2.3.4», зона «%eth0» отбрасывается,
 * IPv6 — в сжатом виде строчными буквами. Не адрес — null.
 */
export function normalizeIp(value) {
  if (typeof value !== 'string') return null;
  let text = value.trim().replace(/%.*$/, '');
  const mapped = text.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) text = mapped[1];
  const version = net.isIP(text);
  if (version === 4) return text.split('.').map(Number).join('.');
  if (version === 6) {
    const n = ipv6ToBigInt(text);
    if (n === null) return null;
    if ((n >> 32n) === 0xffffn) return ipv4FromNumber(Number(n & 0xffffffffn));
    return compressIpv6(n);
  }
  return null;
}

export function ipv4ToNumber(text) {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    n = n * 256 + Number(part);
  }
  return n;
}
const ipv4FromNumber = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');

/** IPv6 → 128-битное число (BigInt); не адрес — null. Хвост может быть IPv4. */
export function ipv6ToBigInt(text) {
  if (typeof text !== 'string' || net.isIP(text) !== 6) return null;
  let source = text.toLowerCase();
  const tail = source.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (tail) {
    const v4 = ipv4ToNumber(tail[1]);
    if (v4 === null) return null;
    source = `${source.slice(0, -tail[1].length)}${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }
  const halves = source.split('::');
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length > 1 ? 8 - head.length - rest.length : 0;
  const groups = [...head, ...Array(fill).fill('0'), ...rest];
  if (groups.length !== 8) return null;
  let n = 0n;
  for (const group of groups) n = (n << 16n) | BigInt(parseInt(group, 16));
  return n;
}

function compressIpv6(n) {
  const groups = [];
  for (let i = 7; i >= 0; i -= 1) groups.push(Number((n >> BigInt(i * 16)) & 0xffffn));
  let bestAt = -1;
  let bestLength = 1;
  for (let i = 0; i < 8;) {
    if (groups[i] !== 0) { i += 1; continue; }
    let j = i;
    while (j < 8 && groups[j] === 0) j += 1;
    if (j - i > bestLength) { bestAt = i; bestLength = j - i; }
    i = j;
  }
  const hex = groups.map((g) => g.toString(16));
  if (bestAt < 0) return hex.join(':');
  return `${hex.slice(0, bestAt).join(':')}::${hex.slice(bestAt + bestLength).join(':')}`;
}

const encodeCountry = (code) => (code.charCodeAt(0) << 8) | code.charCodeAt(1);
const decodeCountry = (n) => String.fromCharCode(n >> 8, n & 255);
const MASK64 = (1n << 64n) - 1n;

/** Таблица диапазонов из строк CSV «начало,конец,код»; порядок и непересечение проверяются. */
export function buildTable(lines) {
  const v4 = { start: [], end: [], code: [] };
  const v6 = { start: [], end: [], code: [] };
  let lastV4 = -1;
  let lastV6 = -1n;
  for (const line of lines) {
    if (!line) continue;
    const [from, to, code] = line.split(',');
    if (!/^[A-Z]{2}$/.test(code || '')) throw new Error(`GEOIP_BAD_LINE: ${line.slice(0, 80)}`);
    if (from.includes(':')) {
      const a = ipv6ToBigInt(from);
      const b = ipv6ToBigInt(to);
      if (a === null || b === null || a > b || a <= lastV6) throw new Error(`GEOIP_BAD_RANGE: ${line.slice(0, 80)}`);
      lastV6 = b;
      v6.start.push(a); v6.end.push(b); v6.code.push(encodeCountry(code));
    } else {
      const a = ipv4ToNumber(from);
      const b = ipv4ToNumber(to);
      if (a === null || b === null || a > b || a <= lastV4) throw new Error(`GEOIP_BAD_RANGE: ${line.slice(0, 80)}`);
      lastV4 = b;
      v4.start.push(a); v4.end.push(b); v4.code.push(encodeCountry(code));
    }
  }
  const pack64 = (list) => {
    const hi = new BigUint64Array(list.length);
    const lo = new BigUint64Array(list.length);
    list.forEach((n, i) => { hi[i] = n >> 64n; lo[i] = n & MASK64; });
    return { hi, lo };
  };
  return {
    v4: { start: Uint32Array.from(v4.start), end: Uint32Array.from(v4.end), code: Uint16Array.from(v4.code) },
    v6: { start: pack64(v6.start), end: pack64(v6.end), code: Uint16Array.from(v6.code) },
    size: v4.start.length + v6.start.length
  };
}

function findV4(t, n) {
  let lo = 0;
  let hi = t.start.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (n < t.start[mid]) hi = mid - 1;
    else if (n > t.end[mid]) lo = mid + 1;
    else return t.code[mid];
  }
  return null;
}
const cmp = (aHi, aLo, bHi, bLo) => (aHi < bHi ? -1 : aHi > bHi ? 1 : aLo < bLo ? -1 : aLo > bLo ? 1 : 0);
function findV6(t, n) {
  const nHi = n >> 64n;
  const nLo = n & MASK64;
  let lo = 0;
  let hi = t.code.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (cmp(nHi, nLo, t.start.hi[mid], t.start.lo[mid]) < 0) hi = mid - 1;
    else if (cmp(nHi, nLo, t.end.hi[mid], t.end.lo[mid]) > 0) lo = mid + 1;
    else return t.code[mid];
  }
  return null;
}

/** Код страны (две буквы) по таблице; «ZZ» (служебные и частные адреса) и не найдено — null. */
export function countryIn(table, ip) {
  if (!table) return null;
  const text = normalizeIp(ip);
  if (!text) return null;
  const code = net.isIP(text) === 4 ? findV4(table.v4, ipv4ToNumber(text)) : findV6(table.v6, ipv6ToBigInt(text));
  if (code === null) return null;
  const country = decodeCountry(code);
  return country === 'ZZ' ? null : country;
}

let table = null;
let state = { status: 'off', file: null, ranges: 0, loadedAt: null };

export const geoipState = () => ({ ...state });
export const countryOf = (ip) => countryIn(table, ip);

/** Загрузка файла из GEOIP_CSV в фоне; ошибка — запись в журнал сервера, страна остаётся null. */
export async function startGeoIp(file = process.env.GEOIP_CSV) {
  if (!file) { state = { status: 'off', file: null, ranges: 0, loadedAt: null }; return state; }
  state = { status: 'loading', file, ranges: 0, loadedAt: null };
  try {
    const stream = createReadStream(file);
    const input = /\.gz$/i.test(file) ? stream.pipe(zlib.createGunzip()) : stream;
    // Ошибка чтения файла (нет файла, нет прав) не теряется на pipe: она доходит до цикла ниже.
    if (input !== stream) stream.on('error', (error) => input.destroy(error));
    const lines = [];
    for await (const line of readline.createInterface({ input, crlfDelay: Infinity })) lines.push(line);
    table = buildTable(lines);
    state = { status: 'ready', file, ranges: table.size, loadedAt: new Date().toISOString() };
  } catch (error) {
    console.error('GeoIP file not loaded:', error.message);
    table = null;
    state = { status: 'failed', file, ranges: 0, loadedAt: null };
  }
  return state;
}
