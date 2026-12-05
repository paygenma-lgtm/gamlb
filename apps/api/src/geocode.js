import { getDb } from './db.js';

function normalize(name) { return name.trim().toLowerCase().replace(/\s+/g, ' '); }

// Геокодирование через бесплатный Nominatim (OpenStreetMap) — без ключа API,
// но с обязательным User-Agent по правилам использования сервиса и не чаще
// одного запроса в секунду (см. usage policy operations.osmfoundation.org).
// Ограничитель общий на процесс: последний зарезервированный момент старта и последнее фактическое обращение.
let reservedAt = 0;
let lastRequestAt = 0;
// Таймаут внешнего запроса (решение владельца 05.11.2026): сбой сервиса не должен держать вызывающую операцию.
export const GEOCODE_TIMEOUT_MS = 8000;
// Срок одного запроса к API: после него новые обращения к внешнему сервису не начинаются.
// Вместе с таймаутом 8 с ответ укладывается в 60 с nginx.
export const GEOCODE_REQUEST_BUDGET_MS = 20000;
export class GeocoderBusyError extends Error {
  constructor() {
    super('Geocoder is busy: request deadline reached');
    this.name = 'GeocoderBusyError';
  }
}

// Ждёт очередного момента для обращения к сервису. Момент резервируется до первого await,
// поэтому параллельные вызовы получают разные моменты. Отказ по сроку момент не занимает.
async function waitForTurn(throttleMs, deadlineAt) {
  const startAt = Math.max(Date.now(), reservedAt + throttleMs, lastRequestAt + throttleMs);
  if (startAt > deadlineAt) throw new GeocoderBusyError();
  reservedAt = startAt;
  // Таймер может сработать чуть раньше срока или с опозданием (занятый цикл событий будит несколько вызовов разом),
  // поэтому после сна шаг сверяется с последним фактическим обращением.
  for (;;) {
    const wait = Math.max(startAt, lastRequestAt + throttleMs) - Date.now();
    if (wait <= 0) break;
    await new Promise(r => setTimeout(r, wait));
  }
  const now = Date.now();
  if (now > deadlineAt) throw new GeocoderBusyError();
  lastRequestAt = now;
}

export async function nominatimSearch(query, { fetchImpl = fetch, timeoutMs = GEOCODE_TIMEOUT_MS, throttleMs = 1100, deadlineAt = Infinity } = {}) {
  await waitForTurn(throttleMs, deadlineAt);
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(query);
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'GAMLB-genealogy-platform/1.0 (contact via gamlb.org)' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) return null;
  const results = await res.json();
  return results[0] || null;
}

// Название места в журнал не пишется: это данные пользователя.
function skipBusyPlace() {
  console.warn('[geocode] срок запроса истёк: место не геокодировано и в places не добавлено');
  return null;
}

// Находит место по имени в уже сохранённых (без повторного геокодирования),
// либо геокодирует через Nominatim и сохраняет результат на будущее.
// При недоступности сервиса геокодирования — не роняет вызывающую операцию,
// просто сохраняет место без координат (не попадёт на карту, но не потеряется).
// Если срок запроса (deadlineAt) прошёл или очередь к сервису в него не укладывается, возвращает null и строку
// в places не создаёт: вызывающий сохраняет название текстом, а место можно геокодировать в другой раз.
export async function geocodeAndUpsertPlace(name, { db: injectedDb, search = nominatimSearch, deadlineAt = Infinity } = {}) {
  const trimmed = (name || '').trim();
  if (!trimmed) return null;
  const db = injectedDb || getDb();
  const normalized = normalize(trimmed);

  const existing = (await db.query('select * from places where normalized_name = $1', [normalized])).rows[0];
  if (existing) return existing;

  if (Date.now() > deadlineAt) return skipBusyPlace();

  let lat = null, lon = null;
  try {
    const found = await search(trimmed, { deadlineAt });
    if (found) { lat = Number(found.lat); lon = Number(found.lon); }
  } catch (error) {
    if (error instanceof GeocoderBusyError) return skipBusyPlace();
    console.error('Geocoding failed for "' + trimmed + '":', error.message);
  }

  const { rows } = await db.query(
    'insert into places (name, normalized_name, latitude, longitude) values ($1,$2,$3,$4) returning *',
    [trimmed, normalized, lat, lon]
  );
  return rows[0];
}
