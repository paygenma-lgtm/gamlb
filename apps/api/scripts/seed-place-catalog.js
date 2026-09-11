#!/usr/bin/env node
// Ручной загрузчик исторического каталога «История меннонитов».
//
// Скрипт НЕ запускается автоматически при миграции и при старте контейнера.
// Исторические данные, источники и уровни достоверности загружаются
// контролируемо: сначала проверка, потом явное подтверждение.
//
// Использование:
//   node scripts/seed-place-catalog.js                 — проверка (dry-run), запись не производится
//   node scripts/seed-place-catalog.js --apply         — загрузка в базу
//   node scripts/seed-place-catalog.js --apply --force — загрузка с перезаписью существующих строк
//   node scripts/seed-place-catalog.js --dir <путь>    — другой каталог с CSV
//
// Без --apply скрипт только читает CSV, проверяет их и печатает отчёт.
// Загрузка идемпотентна по slug: повторный прогон без --force ничего не портит.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, withTransaction } from '../src/db.js';
import {
  DATE_PRECISIONS,
  HISTORICAL_STATUSES,
  CATALOG_STATUSES,
  PLACE_TYPES,
  ROUTE_TYPES,
  ROUTE_DIRECTIONALITIES,
  ROUTE_PLACE_ROLES,
  CONFIDENCE_LEVELS,
  EVENT_SOURCE_TYPES,
  NAME_KINDS,
  routeRoleAllowed,
  validateEnumValue
} from '../src/history/domain.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SEED_DIR = path.resolve(HERE, '../../../data/colonies/seed');

const FILES = {
  placesEarly: '01-netherlands-lower-germany-origins.csv',
  placesLate: '02-netherlands-prussia-networks-1574-1789.csv',
  descriptions: '03-place-descriptions.csv',
  names: '04-place-names.csv',
  placePeriods: '05-place-periods.csv',
  routes: '06-routes.csv',
  routeTypes: '07-route-types.csv',
  routePlaces: '08-route-places.csv',
  routePeriods: '09-route-periods.csv',
  events: '10-events.csv',
  eventPeriods: '11-event-periods.csv',
  citations: '12-citations.csv',
  confessions: '13-place-confessions.csv',
  placesLegacy: '14-russia-soviet-colonies-legacy.csv'
};

// Словари значений берутся из доменного модуля. Локальных массивов здесь нет:
// расхождение между загрузчиком и остальным кодом уже случалось.
//
// Роль конфессии в доменный словарь не вынесена: утверждённого набора конфессий
// нет, а сама роль проверяется ограничением в SQL. Список держится локально
// и осознанно — это не доменный словарь каталога.
const PLACE_CONFESSION_ROLES = ['founders', 'community', 'population', 'presence'];
const CITATION_KINDS = ['place', 'event', 'route', 'period'];

/**
 * Разбор CSV по RFC 4180: кавычки, экранированные кавычки, переводы строк
 * внутри полей. Сторонние библиотеки намеренно не используются.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const src = text.replace(/^\uFEFF/, '');
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += ch; i += 1; continue;
    }
    if (ch === '"') { inQuotes = true; i += 1; continue; }
    if (ch === ',') { row.push(field); field = ''; i += 1; continue; }
    if (ch === '\r') { i += 1; continue; }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i += 1; continue; }
    field += ch; i += 1;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  if (rows.length === 0) return [];
  const header = rows[0].map(h => h.trim());
  const out = [];
  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r];
    if (cells.length === 1 && cells[0].trim() === '') continue;
    const obj = {};
    for (let c = 0; c < header.length; c += 1) obj[header[c]] = (cells[c] === undefined ? '' : cells[c]).trim();
    obj.__line = r + 1;
    out.push(obj);
  }
  return out;
}

async function readCsv(dir, file) {
  const full = path.join(dir, file);
  const text = await fs.readFile(full, 'utf8');
  return parseCsv(text);
}

function nullIfEmpty(value) {
  return value === undefined || value === '' ? null : value;
}

function intOrNull(value) {
  if (value === undefined || value === '') return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

class Problems {
  constructor() { this.errors = []; this.warnings = []; }
  error(file, line, message) { this.errors.push(`${file}:${line} ${message}`); }
  warn(file, line, message) { this.warnings.push(`${file}:${line} ${message}`); }
  get ok() { return this.errors.length === 0; }
}

function checkEnum(problems, file, row, field, allowed, required) {
  const message = validateEnumValue(field, row[field], allowed, required);
  if (message) problems.error(file, row.__line, message);
}

const PLACE_FILES = data => [
  [FILES.placesEarly, data.placesEarly],
  [FILES.placesLate, data.placesLate],
  [FILES.placesLegacy, data.placesLegacy]
];

function validate(data, problems) {
  const placeSlugs = new Set();
  for (const [file, rows] of PLACE_FILES(data)) {
    for (const row of rows) {
      if (!row.slug) { problems.error(file, row.__line, 'пустой slug'); continue; }
      if (placeSlugs.has(row.slug)) problems.error(file, row.__line, `повтор slug "${row.slug}"`);
      placeSlugs.add(row.slug);
      for (const field of ['name_ru', 'name_de', 'name_en', 'historical_section']) {
        if (!row[field]) problems.error(file, row.__line, `пустое обязательное поле ${field}`);
      }
      checkEnum(problems, file, row, 'place_type', PLACE_TYPES, true);
      checkEnum(problems, file, row, 'catalog_status', CATALOG_STATUSES, true);
      checkEnum(problems, file, row, 'date_precision', DATE_PRECISIONS, true);
      checkEnum(problems, file, row, 'historical_status', HISTORICAL_STATUSES, true);
      checkEnum(problems, file, row, 'confidence_level', CONFIDENCE_LEVELS, true);
    }
  }
  for (const [file, rows] of PLACE_FILES(data)) {
    for (const row of rows) {
      if (row.parent_slug && !placeSlugs.has(row.parent_slug)) {
        problems.error(file, row.__line, `неизвестный parent_slug "${row.parent_slug}"`);
      }
      if (row.parent_slug === row.slug) problems.error(file, row.__line, 'место указано родителем самого себя');
    }
  }

  for (const row of data.descriptions) {
    if (!placeSlugs.has(row.place_slug)) problems.error(FILES.descriptions, row.__line, `неизвестное место "${row.place_slug}"`);
  }
  for (const row of data.names) {
    if (!placeSlugs.has(row.place_slug)) problems.error(FILES.names, row.__line, `неизвестное место "${row.place_slug}"`);
    if (!row.lang) problems.error(FILES.names, row.__line, 'пустой lang');
    if (!row.name) problems.error(FILES.names, row.__line, 'пустое name');
    checkEnum(problems, FILES.names, row, 'name_kind', NAME_KINDS, true);
  }
  for (const row of data.confessions) {
    if (!placeSlugs.has(row.place_slug)) problems.error(FILES.confessions, row.__line, `неизвестное место "${row.place_slug}"`);
    if (!row.confession) problems.error(FILES.confessions, row.__line, 'пустая конфессия');
    checkEnum(problems, FILES.confessions, row, 'role', PLACE_CONFESSION_ROLES, true);
    checkEnum(problems, FILES.confessions, row, 'confidence_level', CONFIDENCE_LEVELS, true);
  }
  for (const row of data.placePeriods) {
    if (!placeSlugs.has(row.place_slug)) problems.error(FILES.placePeriods, row.__line, `неизвестное место "${row.place_slug}"`);
    if (!row.period_slug) problems.error(FILES.placePeriods, row.__line, 'пустой period_slug');
  }

  const routeSlugs = new Set();
  for (const row of data.routes) {
    if (!row.slug) { problems.error(FILES.routes, row.__line, 'пустой slug'); continue; }
    if (routeSlugs.has(row.slug)) problems.error(FILES.routes, row.__line, `повтор slug "${row.slug}"`);
    routeSlugs.add(row.slug);
    for (const field of ['title_ru', 'title_de', 'title_en']) {
      if (!row[field]) problems.error(FILES.routes, row.__line, `пустое обязательное поле ${field}`);
    }
    checkEnum(problems, FILES.routes, row, 'directionality', ROUTE_DIRECTIONALITIES, true);
    checkEnum(problems, FILES.routes, row, 'date_precision', DATE_PRECISIONS, true);
    checkEnum(problems, FILES.routes, row, 'confidence_level', CONFIDENCE_LEVELS, true);
  }
  for (const row of data.routeTypes) {
    if (!routeSlugs.has(row.route_slug)) problems.error(FILES.routeTypes, row.__line, `неизвестный маршрут "${row.route_slug}"`);
    checkEnum(problems, FILES.routeTypes, row, 'route_type', ROUTE_TYPES, true);
  }
  const directionalityBySlug = new Map(data.routes.map(r => [r.slug, r.directionality]));
  for (const row of data.routePlaces) {
    if (!routeSlugs.has(row.route_slug)) problems.error(FILES.routePlaces, row.__line, `неизвестный маршрут "${row.route_slug}"`);
    if (!placeSlugs.has(row.place_slug)) problems.error(FILES.routePlaces, row.__line, `неизвестное место "${row.place_slug}"`);
    checkEnum(problems, FILES.routePlaces, row, 'role', ROUTE_PLACE_ROLES, true);
    const dir = directionalityBySlug.get(row.route_slug);
    if (dir && !routeRoleAllowed(dir, row.role)) {
      problems.error(FILES.routePlaces, row.__line,
        `роль "${row.role}" недопустима для маршрута с направленностью "${dir}"`);
    }
  }
  for (const row of data.routePeriods) {
    if (!routeSlugs.has(row.route_slug)) problems.error(FILES.routePeriods, row.__line, `неизвестный маршрут "${row.route_slug}"`);
    if (!row.period_slug) problems.error(FILES.routePeriods, row.__line, 'пустой period_slug');
  }

  const eventSlugs = new Set();
  for (const row of data.events) {
    if (!row.slug) { problems.error(FILES.events, row.__line, 'пустой slug'); continue; }
    if (eventSlugs.has(row.slug)) problems.error(FILES.events, row.__line, `повтор slug "${row.slug}"`);
    eventSlugs.add(row.slug);
    for (const field of ['title_ru', 'title_de', 'title_en']) {
      if (!row[field]) problems.error(FILES.events, row.__line, `пустое обязательное поле ${field}`);
    }
    if (row.place_slug && !placeSlugs.has(row.place_slug)) {
      problems.error(FILES.events, row.__line, `неизвестное место "${row.place_slug}"`);
    }
    checkEnum(problems, FILES.events, row, 'date_precision', DATE_PRECISIONS, true);
    checkEnum(problems, FILES.events, row, 'historical_status', HISTORICAL_STATUSES, true);
    checkEnum(problems, FILES.events, row, 'source_type', EVENT_SOURCE_TYPES, true);
    checkEnum(problems, FILES.events, row, 'confidence_level', CONFIDENCE_LEVELS, true);
  }
  for (const row of data.eventPeriods) {
    if (!eventSlugs.has(row.event_slug)) problems.error(FILES.eventPeriods, row.__line, `неизвестное событие "${row.event_slug}"`);
    if (!row.period_slug) problems.error(FILES.eventPeriods, row.__line, 'пустой period_slug');
  }

  for (const row of data.citations) {
    checkEnum(problems, FILES.citations, row, 'subject_kind', CITATION_KINDS, true);
    if (!row.source_slug) problems.error(FILES.citations, row.__line, 'пустой source_slug');
    if (!row.subject_slug) { problems.error(FILES.citations, row.__line, 'пустой subject_slug'); continue; }
    if (row.subject_kind === 'place' && !placeSlugs.has(row.subject_slug)) {
      problems.error(FILES.citations, row.__line, `неизвестное место "${row.subject_slug}"`);
    }
    if (row.subject_kind === 'event' && !eventSlugs.has(row.subject_slug)) {
      problems.error(FILES.citations, row.__line, `неизвестное событие "${row.subject_slug}"`);
    }
    if (row.subject_kind === 'route' && !routeSlugs.has(row.subject_slug)) {
      problems.error(FILES.citations, row.__line, `неизвестный маршрут "${row.subject_slug}"`);
    }
  }

  const described = new Set(data.descriptions.map(r => r.place_slug));
  const periodLinked = new Set(data.placePeriods.map(r => r.place_slug));
  const legacySlugs = new Set(data.placesLegacy.map(r => r.slug));
  for (const slug of placeSlugs) {
    if (!described.has(slug) && !legacySlugs.has(slug)) problems.warn('report', 0, `у места "${slug}" нет описания — проверьте report-missing-data.csv`);
    if (!periodLinked.has(slug)) problems.warn('report', 0, `у места "${slug}" нет связи с периодом`);
  }
  return { placeSlugs, routeSlugs, eventSlugs };
}

async function loadIdMap(client, table) {
  const { rows } = await client.query(`select id, slug from ${table}`);
  const map = new Map();
  for (const row of rows) map.set(row.slug, row.id);
  return map;
}

async function apply(data, force) {
  return withTransaction(async client => {
    const stats = {
      placesInserted: 0, placesUpdated: 0, placesSkipped: 0,
      names: 0, descriptions: 0, confessions: 0, placePeriods: 0,
      routes: 0, routeTypes: 0, routePlaces: 0, routePeriods: 0,
      events: 0, eventPeriods: 0, citations: 0
    };

    const periodMap = await loadIdMap(client, 'historical_periods');
    const sourceMap = await loadIdMap(client, 'place_catalog_sources');

    const allPlaces = data.placesEarly.concat(data.placesLate, data.placesLegacy);
    const existingPlaces = await loadIdMap(client, 'place_catalog');

    // Первый проход: строки без родителя, чтобы parent_id всегда был известен.
    const pending = allPlaces.slice();
    let guard = pending.length + 1;
    while (pending.length > 0 && guard > 0) {
      guard -= 1;
      const stillPending = [];
      for (const row of pending) {
        const parentId = row.parent_slug ? existingPlaces.get(row.parent_slug) : null;
        if (row.parent_slug && !parentId) { stillPending.push(row); continue; }
        const existingId = existingPlaces.get(row.slug);
        if (existingId && !force) { stats.placesSkipped += 1; continue; }
        const values = [
          row.slug, parentId, row.place_type, row.historical_section, row.catalog_status,
          row.name_ru, row.name_de, row.name_en,
          nullIfEmpty(row.modern_name), nullIfEmpty(row.modern_country),
          intOrNull(row.year_from), intOrNull(row.year_to),
          row.date_precision, row.historical_status, row.confidence_level, intOrNull(row.sort_order) || 0
        ];
        if (existingId) {
          await client.query(
            `update place_catalog set parent_id=$2, place_type=$3, historical_section=$4, catalog_status=$5,
                    name_ru=$6, name_de=$7, name_en=$8, modern_name=$9, modern_country=$10,
                    year_from=$11, year_to=$12, date_precision=$13, historical_status=$14,
                    confidence_level=$15, sort_order=$16, updated_at=now()
             where slug=$1`, values);
          stats.placesUpdated += 1;
        } else {
          const { rows } = await client.query(
            `insert into place_catalog
               (slug, parent_id, place_type, historical_section, catalog_status,
                name_ru, name_de, name_en, modern_name, modern_country,
                year_from, year_to, date_precision, historical_status, confidence_level, sort_order)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
             returning id`, values);
          existingPlaces.set(row.slug, rows[0].id);
          stats.placesInserted += 1;
        }
      }
      if (stillPending.length === pending.length) {
        throw new Error('циклическая или недостижимая иерархия parent_slug: ' + stillPending.map(r => r.slug).join(', '));
      }
      pending.length = 0;
      pending.push(...stillPending);
    }

    const placeMap = await loadIdMap(client, 'place_catalog');

    for (const row of data.descriptions) {
      const id = placeMap.get(row.place_slug);
      if (!id) continue;
      await client.query(
        `update place_catalog set description_ru=$2, description_de=$3, description_en=$4, updated_at=now()
         where id=$1`,
        [id, nullIfEmpty(row.description_ru), nullIfEmpty(row.description_de), nullIfEmpty(row.description_en)]);
      stats.descriptions += 1;
    }

    for (const row of data.names) {
      const id = placeMap.get(row.place_slug);
      if (!id) continue;
      await client.query(
        `insert into place_catalog_names (place_id, lang, name, name_kind, year_from, year_to)
         values ($1,$2,$3,$4,$5,$6)
         on conflict (place_id, lang, name, name_kind) do nothing`,
        [id, row.lang, row.name, row.name_kind, intOrNull(row.year_from), intOrNull(row.year_to)]);
      stats.names += 1;
    }

    for (const row of data.confessions) {
      const id = placeMap.get(row.place_slug);
      if (!id) continue;
      const exists = await client.query(
        `select 1 from place_catalog_confessions
         where place_id=$1 and confession=$2 and role=$3
           and year_from is not distinct from $4 and year_to is not distinct from $5`,
        [id, row.confession, row.role, intOrNull(row.year_from), intOrNull(row.year_to)]);
      if (exists.rows.length > 0) continue;
      await client.query(
        `insert into place_catalog_confessions
           (place_id, confession, role, year_from, year_to, note, confidence_level)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [id, row.confession, row.role, intOrNull(row.year_from), intOrNull(row.year_to),
          nullIfEmpty(row.note), row.confidence_level]);
      stats.confessions += 1;
    }

    for (const row of data.placePeriods) {
      const placeId = placeMap.get(row.place_slug);
      const periodId = periodMap.get(row.period_slug);
      if (!placeId || !periodId) continue;
      await client.query(
        `insert into historical_period_places (period_id, place_id) values ($1,$2)
         on conflict (period_id, place_id) do nothing`, [periodId, placeId]);
      stats.placePeriods += 1;
    }

    for (const row of data.routes) {
      const values = [
        row.slug, row.directionality, row.title_ru, row.title_de, row.title_en,
        nullIfEmpty(row.description_ru), nullIfEmpty(row.description_de), nullIfEmpty(row.description_en),
        intOrNull(row.year_from), intOrNull(row.year_to), row.date_precision,
        row.confidence_level, intOrNull(row.sort_order) || 0
      ];
      await client.query(
        `insert into place_catalog_routes
           (slug, directionality, title_ru, title_de, title_en,
            description_ru, description_de, description_en,
            year_from, year_to, date_precision, confidence_level, sort_order)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         on conflict (slug) do update set
           directionality=excluded.directionality, title_ru=excluded.title_ru,
           title_de=excluded.title_de, title_en=excluded.title_en,
           description_ru=excluded.description_ru, description_de=excluded.description_de,
           description_en=excluded.description_en, year_from=excluded.year_from,
           year_to=excluded.year_to, date_precision=excluded.date_precision,
           confidence_level=excluded.confidence_level, sort_order=excluded.sort_order,
           updated_at=now()`, values);
      stats.routes += 1;
    }

    const routeMap = await loadIdMap(client, 'place_catalog_routes');

    for (const row of data.routeTypes) {
      const routeId = routeMap.get(row.route_slug);
      if (!routeId) continue;
      await client.query(
        `insert into place_catalog_route_types (route_id, route_type) values ($1,$2)
         on conflict (route_id, route_type) do nothing`, [routeId, row.route_type]);
      stats.routeTypes += 1;
    }

    for (const row of data.routePlaces) {
      const routeId = routeMap.get(row.route_slug);
      const placeId = placeMap.get(row.place_slug);
      if (!routeId || !placeId) continue;
      await client.query(
        `insert into place_catalog_route_places (route_id, place_id, role, sort_order)
         values ($1,$2,$3,$4)
         on conflict (route_id, place_id, role) do update set sort_order=excluded.sort_order`,
        [routeId, placeId, row.role, intOrNull(row.sort_order) || 0]);
      stats.routePlaces += 1;
    }

    for (const row of data.routePeriods) {
      const routeId = routeMap.get(row.route_slug);
      const periodId = periodMap.get(row.period_slug);
      if (!routeId || !periodId) continue;
      await client.query(
        `insert into historical_period_routes (period_id, route_id) values ($1,$2)
         on conflict (period_id, route_id) do nothing`, [periodId, routeId]);
      stats.routePeriods += 1;
    }

    for (const row of data.events) {
      const placeId = row.place_slug ? placeMap.get(row.place_slug) : null;
      const values = [
        row.slug, placeId || null, intOrNull(row.year_from), intOrNull(row.year_to),
        row.date_precision, row.historical_status, row.title_ru, row.title_de, row.title_en,
        nullIfEmpty(row.description_ru), nullIfEmpty(row.description_de), nullIfEmpty(row.description_en),
        row.source_type, row.confidence_level, intOrNull(row.sort_order) || 0
      ];
      await client.query(
        `insert into historical_events
           (slug, place_id, year_from, year_to, date_precision, historical_status,
            title_ru, title_de, title_en, description_ru, description_de, description_en,
            source_type, confidence_level, sort_order)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         on conflict (slug) do update set
           place_id=excluded.place_id, year_from=excluded.year_from, year_to=excluded.year_to,
           date_precision=excluded.date_precision, historical_status=excluded.historical_status,
           title_ru=excluded.title_ru,
           title_de=excluded.title_de, title_en=excluded.title_en,
           description_ru=excluded.description_ru, description_de=excluded.description_de,
           description_en=excluded.description_en, source_type=excluded.source_type,
           confidence_level=excluded.confidence_level, sort_order=excluded.sort_order,
           updated_at=now()`, values);
      stats.events += 1;
    }

    const eventMap = await loadIdMap(client, 'historical_events');

    for (const row of data.eventPeriods) {
      const eventId = eventMap.get(row.event_slug);
      const periodId = periodMap.get(row.period_slug);
      if (!eventId || !periodId) continue;
      await client.query(
        `insert into historical_period_events (period_id, event_id) values ($1,$2)
         on conflict (period_id, event_id) do nothing`, [periodId, eventId]);
      stats.eventPeriods += 1;
    }

    for (const row of data.citations) {
      const sourceId = sourceMap.get(row.source_slug);
      if (!sourceId) continue;
      const placeId = row.subject_kind === 'place' ? placeMap.get(row.subject_slug) : null;
      const eventId = row.subject_kind === 'event' ? eventMap.get(row.subject_slug) : null;
      const routeId = row.subject_kind === 'route' ? routeMap.get(row.subject_slug) : null;
      const periodId = row.subject_kind === 'period' ? periodMap.get(row.subject_slug) : null;
      if (!placeId && !eventId && !routeId && !periodId) continue;
      const { rows } = await client.query(
        `select id from place_catalog_citations
         where source_id=$1
           and place_id is not distinct from $2
           and event_id is not distinct from $3
           and route_id is not distinct from $4
           and period_id is not distinct from $5`,
        [sourceId, placeId || null, eventId || null, routeId || null, periodId || null]);
      if (rows.length > 0) continue;
      await client.query(
        `insert into place_catalog_citations (source_id, place_id, event_id, route_id, period_id, detail)
         values ($1,$2,$3,$4,$5,$6)`,
        [sourceId, placeId || null, eventId || null, routeId || null, periodId || null, nullIfEmpty(row.detail)]);
      stats.citations += 1;
    }

    return stats;
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const shouldApply = argv.includes('--apply');
  const force = argv.includes('--force');
  const dirIndex = argv.indexOf('--dir');
  const seedDir = dirIndex >= 0 && argv[dirIndex + 1] ? path.resolve(argv[dirIndex + 1]) : DEFAULT_SEED_DIR;

  console.log(`Каталог CSV: ${seedDir}`);
  console.log(shouldApply ? 'Режим: ЗАГРУЗКА (--apply)' : 'Режим: проверка без записи (dry-run)');

  const data = {
    placesEarly: await readCsv(seedDir, FILES.placesEarly),
    placesLate: await readCsv(seedDir, FILES.placesLate),
    placesLegacy: await readCsv(seedDir, FILES.placesLegacy),
    confessions: await readCsv(seedDir, FILES.confessions),
    descriptions: await readCsv(seedDir, FILES.descriptions),
    names: await readCsv(seedDir, FILES.names),
    placePeriods: await readCsv(seedDir, FILES.placePeriods),
    routes: await readCsv(seedDir, FILES.routes),
    routeTypes: await readCsv(seedDir, FILES.routeTypes),
    routePlaces: await readCsv(seedDir, FILES.routePlaces),
    routePeriods: await readCsv(seedDir, FILES.routePeriods),
    events: await readCsv(seedDir, FILES.events),
    eventPeriods: await readCsv(seedDir, FILES.eventPeriods),
    citations: await readCsv(seedDir, FILES.citations)
  };

  console.log('');
  console.log('Прочитано строк:');
  console.log(`  места (ранний слой):     ${data.placesEarly.length}`);
  console.log(`  места (поздний слой):    ${data.placesLate.length}`);
  console.log(`  места (прежние колонии): ${data.placesLegacy.length}`);
  console.log(`  конфессии:               ${data.confessions.length}`);
  console.log(`  описания:                ${data.descriptions.length}`);
  console.log(`  варианты названий:       ${data.names.length}`);
  console.log(`  связи место-период:      ${data.placePeriods.length}`);
  console.log(`  маршруты:                ${data.routes.length}`);
  console.log(`  типы маршрутов:          ${data.routeTypes.length}`);
  console.log(`  концы маршрутов:         ${data.routePlaces.length}`);
  console.log(`  связи маршрут-период:    ${data.routePeriods.length}`);
  console.log(`  события:                 ${data.events.length}`);
  console.log(`  связи событие-период:    ${data.eventPeriods.length}`);
  console.log(`  ссылки на источники:     ${data.citations.length}`);

  const problems = new Problems();
  validate(data, problems);

  if (problems.warnings.length > 0) {
    console.log('');
    console.log(`Пробелы (${problems.warnings.length}):`);
    for (const w of problems.warnings) console.log('  ! ' + w);
  }

  if (!problems.ok) {
    console.log('');
    console.log(`Ошибки (${problems.errors.length}):`);
    for (const e of problems.errors) console.log('  x ' + e);
    console.log('');
    console.log('Загрузка не выполнена: сначала исправьте ошибки.');
    process.exitCode = 1;
    return;
  }

  console.log('');
  console.log('Проверка пройдена: ошибок нет.');

  if (!shouldApply) {
    console.log('Запись в базу не производилась. Для загрузки запустите скрипт с ключом --apply.');
    return;
  }

  const missingPeriods = [];
  const periodMap = await loadIdMap(getDb(), 'historical_periods');
  for (const row of data.placePeriods.concat(data.routePeriods, data.eventPeriods)) {
    const slug = row.period_slug;
    if (slug && !periodMap.has(slug) && !missingPeriods.includes(slug)) missingPeriods.push(slug);
  }
  if (missingPeriods.length > 0) {
    console.log('');
    console.log('В базе нет периодов: ' + missingPeriods.join(', '));
    console.log('Сначала примените миграцию 004_place_catalog_periods.sql.');
    process.exitCode = 1;
    return;
  }

  const stats = await apply(data, force);
  console.log('');
  console.log('Загружено:');
  console.log(`  места добавлены:         ${stats.placesInserted}`);
  console.log(`  места обновлены:         ${stats.placesUpdated}`);
  console.log(`  места пропущены:         ${stats.placesSkipped} (уже были; --force перезапишет)`);
  console.log(`  описания:                ${stats.descriptions}`);
  console.log(`  варианты названий:       ${stats.names}`);
  console.log(`  конфессии:               ${stats.confessions}`);
  console.log(`  связи место-период:      ${stats.placePeriods}`);
  console.log(`  маршруты:                ${stats.routes}`);
  console.log(`  типы маршрутов:          ${stats.routeTypes}`);
  console.log(`  концы маршрутов:         ${stats.routePlaces}`);
  console.log(`  связи маршрут-период:    ${stats.routePeriods}`);
  console.log(`  события:                 ${stats.events}`);
  console.log(`  связи событие-период:    ${stats.eventPeriods}`);
  console.log(`  ссылки на источники:     ${stats.citations}`);
  console.log('');
  console.log('Готово.');
}

main()
  .catch(error => {
    console.error('Ошибка загрузчика:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try { await getDb().end(); } catch { /* пул мог не открываться в dry-run */ }
  });
