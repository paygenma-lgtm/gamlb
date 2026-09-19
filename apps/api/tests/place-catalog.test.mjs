// Тесты исторического каталога — без базы данных.
// Запуск: node --test apps/api/tests/place-catalog.test.mjs
//
// Проверяется главное, что легко разъезжается при правках: словари значений
// в SQL-миграции, в API и в CSV должны совпадать. Если кто-то добавит значение
// в одном месте и забудет в другом, тест упадёт до деплоя, а не после.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API = path.resolve(HERE, '..');
const SEED = path.resolve(HERE, '../../../data/colonies/seed');

const migration = fs.readFileSync(path.join(API, 'data/migrations/003_place_catalog.sql'), 'utf8');
const periodsSql = fs.readFileSync(path.join(API, 'data/migrations/004_place_catalog_periods.sql'), 'utf8');
const routerSrc = fs.readFileSync(path.join(API, 'src/place-catalog.js'), 'utf8');
const loaderSrc = fs.readFileSync(path.join(API, 'scripts/seed-place-catalog.js'), 'utf8');

// Эталон — доменный модуль. Собственных копий словарей в тесте нет:
// иначе тест сверял бы код сам с собой.
const domain = await import('../src/history/domain.js');
const { DATE_PRECISIONS, HISTORICAL_STATUSES } = domain;

const uiSource = fs.readFileSync(
  path.resolve(HERE, '../../web/src/features/history-map/HistoryMapView.jsx'), 'utf8');

/**
 * Читает список значений из SQL-ограничения. Столбец role встречается в двух
 * таблицах с разными наборами, поэтому поиск при необходимости ограничивается
 * телом конкретной таблицы.
 */
function sqlCheckValues(sql, column, table) {
  let scope = sql;
  if (table) {
    const start = sql.indexOf('create table if not exists ' + table);
    if (start === -1) return null;
    scope = sql.slice(start, sql.indexOf(');', start));
  }
  const match = scope.match(new RegExp(column + "\\s+in\\s+\\(([^)]+)\\)"));
  if (!match) return null;
  return match[1].split(',').map(part => part.trim().replace(/^'|'$/g, ''));
}

function jsArrayValues(source, name) {
  const match = source.match(new RegExp('const ' + name + " = \\[([^\\]]+)\\]"));
  if (!match) return null;
  return match[1].split(',').map(part => part.trim().replace(/^'|'$/g, ''));
}

function readCsv(file) {
  const text = fs.readFileSync(path.join(SEED, file), 'utf8').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; continue; }
        inQuotes = false; continue;
      }
      field += ch; continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === ',') { row.push(field); field = ''; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += ch;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  const header = rows.shift().map(h => h.trim());
  return rows
    .filter(cells => !(cells.length === 1 && cells[0].trim() === ''))
    .map(cells => Object.fromEntries(header.map((h, idx) => [h, (cells[idx] || '').trim()])));
}

// Каждый доменный словарь сверяется со списком в SQL-ограничении.
// SQL не может импортировать JavaScript, поэтому совпадение проверяется здесь.
const SQL_COLUMNS = [
  ['date_precision', 'DATE_PRECISIONS'],
  ['historical_status', 'HISTORICAL_STATUSES'],
  ['catalog_status', 'CATALOG_STATUSES'],
  ['place_type', 'PLACE_TYPES'],
  ['scope', 'PERIOD_SCOPES'],
  ['route_type', 'ROUTE_TYPES'],
  ['directionality', 'ROUTE_DIRECTIONALITIES'],
  ['role', 'ROUTE_PLACE_ROLES', 'place_catalog_route_places'],
  ['confidence_level', 'CONFIDENCE_LEVELS'],
  ['name_kind', 'NAME_KINDS']
];

test('доменные словари совпадают со списками в SQL-ограничениях', () => {
  for (const [column, dictionary, table] of SQL_COLUMNS) {
    const sqlValues = sqlCheckValues(migration, column, table);
    assert.ok(sqlValues, 'в миграции нет ограничения на ' + column);
    assert.deepEqual(sqlValues, [...domain[dictionary]],
      `${column}: SQL и ${dictionary} разошлись`);
  }
});

test('оба набора source_type совпадают со своими ограничениями', () => {
  const all = [...migration.matchAll(/source_type\s+in\s+\(([^)]+)\)/g)]
    .map(match => match[1].split(',').map(part => part.trim().replace(/^'|'$/g, '')));
  assert.equal(all.length, 2, 'ожидались ограничения у событий и у библиографии');
  const sets = all.map(values => values.join(','));
  assert.ok(sets.includes([...domain.EVENT_SOURCE_TYPES].join(',')), 'набор событий разошёлся');
  assert.ok(sets.includes([...domain.SOURCE_TYPES].join(',')), 'набор библиографии разошёлся');
});

test('роутер и загрузчик не держат своих копий словарей', () => {
  for (const [name, source] of [['роутер', routerSrc], ['загрузчик', loaderSrc]]) {
    assert.ok(/history\/domain\.js/.test(source), name + ' не импортирует доменный модуль');
    for (const [, dictionary] of SQL_COLUMNS) {
      const localArray = new RegExp('const ' + dictionary + "\\s*=\\s*\\[");
      assert.ok(!localArray.test(source), `${name}: локальная копия ${dictionary}`);
    }
  }
});

test('роутер не объявляет собственных zod-схем каталога', () => {
  for (const schema of ['placeSchema', 'periodSchema', 'routeSchema', 'eventSchema', 'sourceSchema']) {
    assert.ok(!new RegExp('const ' + schema + '\\s*=\\s*z\\.object').test(routerSrc),
      'схема ' + schema + ' объявлена в роутере, а должна приходить из домена');
    assert.ok(new RegExp('\\b' + schema + '\\b').test(routerSrc), 'схема ' + schema + ' не используется');
  }
});

test('подписи интерфейса покрывают доменные словари и ничего лишнего', () => {
  const labelKeys = name => {
    const start = uiSource.indexOf('const ' + name + ' = {');
    assert.ok(start > -1, 'в интерфейсе нет словаря ' + name);
    const body = uiSource.slice(start, uiSource.indexOf('\n};', start));
    return [...body.matchAll(/^\s{2}([a-z_]+):\s*\{/gm)].map(match => match[1]);
  };
  assert.deepEqual(labelKeys('HISTORICAL_STATUS_LABELS').sort(), [...HISTORICAL_STATUSES].sort());
  assert.deepEqual(labelKeys('PRECISION_LABELS').sort(), [...DATE_PRECISIONS].sort());
  assert.deepEqual(labelKeys('ROUTE_TYPE_LABELS').sort(), [...domain.ROUTE_TYPES].sort());
  assert.deepEqual(labelKeys('ROLE_LABELS').sort(), [...domain.ROUTE_PLACE_ROLES].sort());
  assert.deepEqual(labelKeys('TYPE_LABELS').sort(), [...domain.PLACE_TYPES].sort());
});

test('интерфейс не держит литеральных массивов доменных значений', () => {
  for (const dictionary of ['DATE_PRECISIONS', 'HISTORICAL_STATUSES', 'PLACE_TYPES', 'ROUTE_TYPES']) {
    const values = domain[dictionary];
    const literal = '[' + values.map(v => `'${v}'`).join(', ') + ']';
    assert.ok(!uiSource.includes(literal), 'в интерфейсе остался массив ' + dictionary);
  }
});

test('доменные словари заморожены', () => {
  for (const [, dictionary] of SQL_COLUMNS) {
    assert.ok(Object.isFrozen(domain[dictionary]), dictionary + ' не заморожен');
  }
});

test('чистые функции домена работают предсказуемо', () => {
  assert.equal(domain.derivePrecision(1525, 1536), 'range');
  assert.equal(domain.derivePrecision(1621, null), 'exact');
  assert.equal(domain.derivePrecision(null, null), 'unknown');
  assert.equal(domain.derivePrecision(1525, null, true), 'circa');
  assert.equal(domain.isOpenEnded({ year_to: null, historical_status: 'continuing' }), true);
  assert.equal(domain.isOpenEnded({ year_to: null, historical_status: 'unknown' }), false);
  assert.equal(domain.isOpenEnded({ year_to: 1789, historical_status: 'continuing' }), false);
  assert.equal(domain.routeRoleAllowed('undirected', 'node'), true);
  assert.equal(domain.routeRoleAllowed('undirected', 'origin'), false);
  assert.equal(domain.routeRoleAllowed('directed', 'node'), false);
  assert.equal(domain.routeRoleAllowed('directed', 'destination'), true);
  assert.equal(domain.sqlCheckList(['a', 'b']), "'a','b'");
  assert.equal(domain.validateEnumValue('x', 'circa', DATE_PRECISIONS, true), null);
  assert.match(domain.validateEnumValue('x', 'about', DATE_PRECISIONS, true), /недопустимое/);
  assert.match(domain.validateEnumValue('x', '', DATE_PRECISIONS, true), /пустое/);
  assert.equal(domain.validateEnumValue('x', '', DATE_PRECISIONS, false), null);
});

test('historical_status есть в трёх таблицах', () => {
  for (const table of ['historical_periods', 'place_catalog', 'historical_events']) {
    const start = migration.indexOf('create table if not exists ' + table);
    assert.ok(start > -1, 'нет таблицы ' + table);
    const body = migration.slice(start, migration.indexOf(');', start));
    assert.ok(body.includes('historical_status'), 'нет historical_status в ' + table);
  }
});

test('старые значения точности нигде не остались', () => {
  // В блоке выравнивания старые значения упоминаются законно — как то,
  // из чего идёт перевод. Проверяются значения по умолчанию, вставки и данные.
  const withoutAlignment = migration.slice(migration.indexOf('$align$;') + 8);
  for (const obsolete of ["'about'", "'month_year'", "'between'", "'calculated'", "'year'"]) {
    assert.ok(!withoutAlignment.includes(obsolete), 'в описании таблиц осталось ' + obsolete);
    assert.ok(!new RegExp("default " + obsolete).test(migration), 'значение по умолчанию ' + obsolete);
  }
  for (const obsolete of ["'about'", "'month_year'", "'between'", "'calculated'"]) {
    assert.ok(!periodsSql.includes(obsolete), 'в периодах осталось ' + obsolete);
  }
  const placeFiles = [
    '01-netherlands-lower-germany-origins.csv',
    '02-netherlands-prussia-networks-1574-1789.csv',
    '14-russia-soviet-colonies-legacy.csv'
  ];
  for (const file of placeFiles) {
    for (const row of readCsv(file)) {
      assert.ok(DATE_PRECISIONS.includes(row.date_precision), file + ': ' + row.date_precision);
      assert.ok(HISTORICAL_STATUSES.includes(row.historical_status), file + ': ' + row.historical_status);
      assert.ok(domain.CATALOG_STATUSES.includes(row.catalog_status), file + ': ' + row.catalog_status);
      assert.ok(domain.PLACE_TYPES.includes(row.place_type), file + ': ' + row.place_type);
      assert.ok(domain.CONFIDENCE_LEVELS.includes(row.confidence_level), file + ': ' + row.confidence_level);
    }
  }
  for (const row of readCsv('10-events.csv')) {
    assert.ok(DATE_PRECISIONS.includes(row.date_precision), 'событие: ' + row.date_precision);
    assert.ok(HISTORICAL_STATUSES.includes(row.historical_status), 'событие: ' + row.historical_status);
    assert.ok(domain.EVENT_SOURCE_TYPES.includes(row.source_type), 'событие: ' + row.source_type);
  }
  for (const row of readCsv('06-routes.csv')) {
    assert.ok(DATE_PRECISIONS.includes(row.date_precision), 'маршрут: ' + row.date_precision);
    assert.ok(domain.ROUTE_DIRECTIONALITIES.includes(row.directionality), 'маршрут: ' + row.directionality);
  }
  for (const row of readCsv('07-route-types.csv')) {
    assert.ok(domain.ROUTE_TYPES.includes(row.route_type), 'тип маршрута: ' + row.route_type);
  }
  for (const row of readCsv('04-place-names.csv')) {
    assert.ok(domain.NAME_KINDS.includes(row.name_kind), 'вариант названия: ' + row.name_kind);
  }
});

test('верхняя запись Нидерландов: 1525, открытый конец, circa, continuing', () => {
  const root = readCsv('01-netherlands-lower-germany-origins.csv').find(r => r.slug === 'netherlands-region');
  assert.ok(root, 'нет записи netherlands-region');
  assert.equal(root.parent_slug, '');
  assert.equal(root.year_from, '1525');
  assert.equal(root.year_to, '', 'у продолжающейся истории конец должен быть пустым');
  assert.equal(root.date_precision, 'circa');
  assert.equal(root.historical_status, 'continuing');
});

test('нидерландская история не заканчивается 1789 или 1956', () => {
  assert.ok(periodsSql.includes("('netherlands-modern-continuity'"), 'нет периода продолжения');
  assert.ok(periodsSql.includes("1789, null, 'range', 'continuing'"), 'период продолжения закрыт годом');
  const links = readCsv('05-place-periods.csv');
  assert.ok(links.some(l => l.place_slug === 'netherlands-region' && l.period_slug === 'netherlands-modern-continuity'));
  // 1956 допустим только у русско-советского и туркестанского охвата
  const closing1956 = [...periodsSql.matchAll(/\('([a-z-]+)', \d+, '[a-z_]+', \d+, 1956,/g)].map(m => m[1]);
  assert.deepEqual(closing1956.sort(), ['soviet-period', 'turkestan']);
});

test('описание Нидерландов не утверждает основание церкви в 1525 году', () => {
  const row = readCsv('03-place-descriptions.csv').find(r => r.place_slug === 'netherlands-region');
  assert.ok(row, 'нет описания netherlands-region');
  assert.ok(/не дата основания/i.test(row.description_ru), 'в описании нет оговорки про 1525 год');
  assert.ok(/1530/.test(row.description_ru), 'в описании нет отсылки к 1530-м годам');
});

test('у Мюнстера нет меннонитской конфессии и он помечен как контекст', () => {
  const muenster = readCsv('01-netherlands-lower-germany-origins.csv').find(r => r.slug === 'hochstift-muenster');
  assert.equal(muenster.catalog_status, 'context_only');
  const confessionFile = path.join(SEED, '13-place-confessions.csv');
  if (fs.existsSync(confessionFile)) {
    const rows = readCsv('13-place-confessions.csv');
    assert.ok(!rows.some(r => r.place_slug === 'hochstift-muenster' && /mennon/i.test(r.confession)));
  }
});

test('иерархия мест: один корень на слой и все родители существуют', () => {
  const places = readCsv('01-netherlands-lower-germany-origins.csv')
    .concat(readCsv('02-netherlands-prussia-networks-1574-1789.csv'))
    .concat(readCsv('14-russia-soviet-colonies-legacy.csv'));
  const slugs = new Set(places.map(p => p.slug));
  assert.equal(slugs.size, places.length, 'есть повторяющиеся slug');
  for (const place of places) {
    if (!place.parent_slug) continue;
    assert.ok(slugs.has(place.parent_slug), 'неизвестный родитель: ' + place.parent_slug);
  }
  const roots = places.filter(p => !p.parent_slug).map(p => p.slug).sort();
  assert.deepEqual(roots, ['low-german-region', 'netherlands-region', 'russia-soviet-space', 'weichselraum']);
});

test('роли концов маршрута согласованы с directionality', () => {
  const routes = new Map(readCsv('06-routes.csv').map(r => [r.slug, r.directionality]));
  for (const point of readCsv('08-route-places.csv')) {
    const direction = routes.get(point.route_slug);
    assert.ok(direction, 'неизвестный маршрут: ' + point.route_slug);
    assert.ok(domain.routeRoleAllowed(direction, point.role),
      `${point.route_slug}: роль "${point.role}" недопустима при "${direction}"`);
  }
});

test('миграция умеет выравнивать уже развёрнутую схему', () => {
  assert.ok(migration.includes("to_regclass('public.place_catalog')"), 'нет проверки существующей таблицы');
  for (const table of ['place_catalog', 'historical_periods', 'historical_events']) {
    assert.ok(new RegExp('alter table ' + table + '\\s+add column if not exists historical_status').test(migration),
      'нет добавления historical_status в ' + table);
  }
  const dropAt = migration.indexOf('drop constraint');
  const updateAt = migration.indexOf('update place_catalog set date_precision');
  const addAt = migration.indexOf('add constraint');
  assert.ok(dropAt > -1 && updateAt > dropAt && addAt > updateAt,
    'порядок должен быть: снять ограничения, переписать значения, поставить новые');
  assert.ok(periodsSql.includes('update historical_periods p set date_precision'),
    'периоды, вставленные ранее, не обновляются');
});
