import { getDb } from './db.js';

function normalize(name) { return name.trim().toLowerCase().replace(/\s+/g, ' '); }

// Геокодирование через бесплатный Nominatim (OpenStreetMap) — без ключа API,
// но с обязательным User-Agent по правилам использования сервиса и не чаще
// одного запроса в секунду (см. usage policy operations.osmfoundation.org).
let lastRequestAt = 0;
// Таймаут внешнего запроса (решение владельца 05.11.2026): сбой сервиса не должен держать вызывающую операцию.
export const GEOCODE_TIMEOUT_MS = 8000;
export async function nominatimSearch(query, { fetchImpl = fetch, timeoutMs = GEOCODE_TIMEOUT_MS, throttleMs = 1100 } = {}) {
  const wait = throttleMs - (Date.now() - lastRequestAt);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastRequestAt = Date.now();
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(query);
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'GAMLB-genealogy-platform/1.0 (contact via gamlb.org)' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) return null;
  const results = await res.json();
  return results[0] || null;
}

// Находит место по имени в уже сохранённых (без повторного геокодирования),
// либо геокодирует через Nominatim и сохраняет результат на будущее.
// При недоступности сервиса геокодирования — не роняет вызывающую операцию,
// просто сохраняет место без координат (не попадёт на карту, но не потеряется).
export async function geocodeAndUpsertPlace(name, { db: injectedDb, search = nominatimSearch } = {}) {
  const trimmed = (name || '').trim();
  if (!trimmed) return null;
  const db = injectedDb || getDb();
  const normalized = normalize(trimmed);

  const existing = (await db.query('select * from places where normalized_name = $1', [normalized])).rows[0];
  if (existing) return existing;

  let lat = null, lon = null;
  try {
    const found = await search(trimmed);
    if (found) { lat = Number(found.lat); lon = Number(found.lon); }
  } catch (error) {
    console.error('Geocoding failed for "' + trimmed + '":', error.message);
  }

  const { rows } = await db.query(
    'insert into places (name, normalized_name, latitude, longitude) values ($1,$2,$3,$4) returning *',
    [trimmed, normalized, lat, lon]
  );
  return rows[0];
}
