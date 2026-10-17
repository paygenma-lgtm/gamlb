// Список разрешённых IP для панели администратора (решение владельца D50).
//
// Действует только на /api/admin. Пустой список — проверка выключена. Записи — точные
// адреса или подсети (CIDR, например 203.0.113.0/24 или 2001:db8::/48; /0 запрещён).
// Список нельзя сохранить, если в нём нет текущего адреса администратора — защита от
// блокировки себя. Аварийный выключатель — ADMIN_IP_ALLOWLIST_OFF=true в окружении
// сервера. Если список прочитать нельзя (сбой базы), проверка пропускается: так решил
// владелец («пускать»). На боевом пользоваться только после проверки цепочки прокси
// (WORK_PLAN 1.7): до неё вместо адреса посетителя виден адрес прокси.

import net from 'node:net';
import { getDb } from './db.js';
import { ADMIN_IP_ALLOWLIST, readSetting } from './adminSettings.js';
import { normalizeIp } from './geoip.js';

export const MAX_ALLOWLIST = 100;
const CACHE_MS = 30 * 1000;

/** Запись списка в единой форме: адрес или «адрес/префикс»; ошибка — null. */
export function normalizeEntry(value) {
  if (typeof value !== 'string') return null;
  const [rawAddress, rawPrefix, extra] = value.trim().split('/');
  if (extra !== undefined) return null;
  const address = normalizeIp(rawAddress);
  if (!address) return null;
  if (rawPrefix === undefined) return address;
  if (!/^\d{1,3}$/.test(rawPrefix)) return null;
  const prefix = Number(rawPrefix);
  const max = net.isIP(address) === 4 ? 32 : 128;
  if (prefix < 1 || prefix > max) return null;
  return prefix === max ? address : `${address}/${prefix}`;
}

/** Проверка и приведение списка: { list } или { error, entry }. Повторы убираются. */
export function parseAllowlist(input) {
  if (!Array.isArray(input)) return { error: 'INVALID_ALLOWLIST' };
  const list = [];
  for (const raw of input) {
    if (typeof raw === 'string' && !raw.trim()) continue;
    const entry = normalizeEntry(raw);
    if (!entry) return { error: 'INVALID_IP_ENTRY', entry: String(raw).slice(0, 80) };
    if (!list.includes(entry)) list.push(entry);
  }
  if (list.length > MAX_ALLOWLIST) return { error: 'ALLOWLIST_TOO_LONG' };
  return { list };
}

/** Входит ли адрес в список (адреса и подсети, IPv4 и IPv6). */
export function ipAllowed(list, ip) {
  const address = normalizeIp(ip);
  if (!address) return false;
  const blocks = new net.BlockList();
  for (const entry of list) {
    const [base, prefix] = entry.split('/');
    const family = net.isIP(base) === 4 ? 'ipv4' : 'ipv6';
    if (prefix) blocks.addSubnet(base, Number(prefix), family);
    else blocks.addAddress(base, family);
  }
  return blocks.check(address, net.isIP(address) === 4 ? 'ipv4' : 'ipv6');
}

export const allowlistSwitchedOff = () => process.env.ADMIN_IP_ALLOWLIST_OFF === 'true';

let cache = null;
export const forgetAllowlist = () => { cache = null; };

async function currentList(db) {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.list;
  const { value } = await readSetting(db, ADMIN_IP_ALLOWLIST);
  const parsed = parseAllowlist(value);
  if (parsed.error) console.error('Admin IP allowlist in settings is invalid, check skipped:', parsed.error);
  const list = parsed.list || [];
  cache = { at: Date.now(), list };
  return list;
}

/** Замок для /api/admin: адрес не из списка — 403 ADMIN_IP_NOT_ALLOWED. */
export function requireAllowedIp(db = null) {
  return async (req, res, next) => {
    if (allowlistSwitchedOff()) return next();
    let list;
    try { list = await currentList(db || getDb()); }
    catch (error) {
      console.error('Admin IP allowlist not read, check skipped:', error.message);
      return next();
    }
    if (!list.length || ipAllowed(list, req.ip)) return next();
    res.status(403).json({ error: 'ADMIN_IP_NOT_ALLOWED' });
  };
}
