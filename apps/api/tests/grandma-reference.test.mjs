// Справочник GRanDMA (apps/api/src/grandmaReference.js, миграция 021).
//
// Решение владельца 12.10.2026: весь файл GRanDMA лежит в закрытом справочнике,
// виден только администратору, живые тоже загружаются. Живой — тот, кто моложе
// 100 лет (по году рождения из файла) и у кого в файле нет записи о смерти;
// у кого нет года рождения и смерти — «неизвестно». Значения записей
// переносятся как лежат в файле (правила, раздел 51).
//
// База и сеть не нужны: разбирается текст файлов и блоки GEDCOM.
//
// Запуск: node --test apps/api/tests/grandma-reference.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { livingStatusOf, personRows, familyRows, readBlocks } from '../src/grandmaReference.js';
import { extractFamily, extractPerson, parseTree } from '../src/grandmaGedcom.js';

const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../data/migrations/021_grandma_reference.sql', import.meta.url), 'utf8');
const router = readFileSync(new URL('../src/grandmaRef.js', import.meta.url), 'utf8');

const person = (lines) => extractPerson(parseTree(lines.join('\n'))[0]);
const event = (type, date) => ({ type, date });

// ── Живой / умерший / неизвестно ─────────────────────────────────────

test('запись о смерти в файле — умерший, даже без даты', () => {
  assert.deepEqual(livingStatusOf({ events: [event('birth', '1990'), event('death', null)], asOfYear: 2026 }), {
    status: 'deceased',
    basis: 'death_record'
  });
});

test('моложе 100 лет и без записи о смерти — живой', () => {
  assert.deepEqual(livingStatusOf({ events: [event('birth', '13 DEC 1939')], asOfYear: 2026 }), { status: 'living', basis: 'age' });
  assert.deepEqual(livingStatusOf({ events: [event('birth', 'ABT 1950')], asOfYear: 2026 }), { status: 'living', basis: 'age' });
});

test('100 лет и старше без записи о смерти — умерший по возрасту', () => {
  assert.deepEqual(livingStatusOf({ events: [event('birth', '1869')], asOfYear: 2026 }), { status: 'deceased', basis: 'age' });
  assert.deepEqual(livingStatusOf({ events: [event('birth', '1926')], asOfYear: 2026 }), { status: 'deceased', basis: 'age' });
  assert.deepEqual(livingStatusOf({ events: [event('birth', '1927')], asOfYear: 2026 }), { status: 'living', basis: 'age' });
});

test('несколько BIRT: берётся первая запись с датой (в файле №143493: пустая, затем 31 MAY 1940)', () => {
  const events = [event('birth', null), event('birth', '31 MAY 1940')];
  assert.deepEqual(livingStatusOf({ events, asOfYear: 2026 }), { status: 'living', basis: 'age' });
  const rows = personRows(person(['0 @I143493@ INDI', '1 NAME A /B/', '1 BIRT', '1 BIRT', '2 DATE 31 MAY 1940']), 2026);
  assert.equal(rows.person.birth_date, '31 MAY 1940');
  assert.equal(rows.person.birth_year, 1940);
  assert.equal(rows.events.length, 2, 'обе записи BIRT остаются в событиях');
});

test('нет года рождения и нет смерти — неизвестно, а не живой и не умерший', () => {
  assert.deepEqual(livingStatusOf({ events: [], asOfYear: 2026 }), { status: 'unknown', basis: 'no_birth_year' });
  assert.deepEqual(livingStatusOf({ events: [event('birth', null)], asOfYear: 2026 }), { status: 'unknown', basis: 'no_birth_year' });
  assert.deepEqual(livingStatusOf({ events: [event('birth', 'unknown')], asOfYear: 2026 }), { status: 'unknown', basis: 'no_birth_year' });
});

// ── Строки справочника: значения как в файле ────────────────────────

const HEINRICH = [
  '0 @I500019@ INDI',
  '1 NAME Heinrich Jacob /Martens/',
  '2 SOUR @S7@',
  '3 PAGE Liebenau',
  '1 SEX M',
  '1 REFN 500019',
  '1 REFN K-12',
  '1 BIRT',
  '2 DATE 28 JAN 1869',
  '2 PLAC Wernersdorf, Molotschna, South Russia',
  '1 DEAT',
  '2 DATE 18 OCT 1942',
  '2 PLAC Muhlhausen',
  '2 NOTE Ort laut Kirchenbuch',
  '1 NOTE Lehrer in Wernersdorf',
  '1 SOUR @S7@',
  '2 PAGE Seite 4',
  '1 CHAN',
  '2 DATE 12 FEB 2025',
  '1 _FGRAVE Friedhof Nord'
];

test('человек: имя, пол, события и места ровно как в файле', () => {
  const rows = personRows(person(HEINRICH), 2026);
  assert.equal(rows.person.gm, '500019');
  assert.equal(rows.person.given_name, 'Heinrich Jacob');
  assert.equal(rows.person.surname, 'Martens');
  assert.equal(rows.person.sex, 'male');
  assert.equal(rows.person.birth_date, '28 JAN 1869');
  assert.equal(rows.person.birth_place, 'Wernersdorf, Molotschna, South Russia');
  assert.equal(rows.person.birth_year, 1869);
  assert.equal(rows.person.death_date, '18 OCT 1942');
  assert.equal(rows.person.death_place, 'Muhlhausen');
  assert.equal(rows.person.living_status, 'deceased');
  assert.equal(rows.person.living_basis, 'death_record');
  assert.deepEqual(
    rows.events.map((e) => [e.event_type, e.date_original, e.place]),
    [
      ['birth', '28 JAN 1869', 'Wernersdorf, Molotschna, South Russia'],
      ['death', '18 OCT 1942', 'Muhlhausen']
    ]
  );
});

test('дата записи об источнике не попадает на смерть (ошибка 17.09)', () => {
  const rows = personRows(
    person([
      '0 @I1@ INDI',
      '1 NAME A /B/',
      '1 BIRT',
      '2 DATE 1 JAN 1900',
      '1 DEAT',
      '2 SOUR @S1@',
      '3 DATA',
      '4 DATE 15 FEB 2025'
    ]),
    2026
  );
  assert.equal(rows.person.death_date, null);
  assert.equal(rows.events.find((e) => e.event_type === 'death').date_original, null);
});

test('заметки и прочие теги сохраняются, ничего не теряется', () => {
  const rows = personRows(person(HEINRICH), 2026);
  const kinds = rows.notes.map((n) => [n.kind, n.body, n.eventIndex]);
  assert.deepEqual(
    kinds.sort((a, b) => String(a[0] + a[1]).localeCompare(String(b[0] + b[1]))),
    [
      ['chan', '12 FEB 2025', null],
      ['event_note', 'Ort laut Kirchenbuch', 1],
      ['fgrave', 'Friedhof Nord', null],
      ['note', 'Lehrer in Wernersdorf', null],
      ['refn', 'K-12', null]
    ]
  );
  assert.ok(rows.citations.some((c) => c.sourceRef === 'S7' && c.page === 'Seite 4' && c.eventIndex === null));
});

test('нет значения в файле — null, а не догадка', () => {
  const rows = personRows(person(['0 @I2@ INDI', '1 NAME /Peters/', '1 SEX U']), 2026);
  assert.equal(rows.person.given_name, '');
  assert.equal(rows.person.surname, 'Peters');
  assert.equal(rows.person.sex, null);
  assert.equal(rows.person.birth_date, null);
  assert.equal(rows.person.birth_year, null);
  assert.equal(rows.person.living_status, 'unknown');
});

test('нет строки NAME в файле — имени нет (null), «Unknown» не подставляется', () => {
  const rows = personRows(person(['0 @I9@ INDI', '1 SEX M']), 2026);
  assert.equal(rows.person.given_name, null);
  assert.equal(rows.person.surname, null);
});

test('семья: супруги, дети (с признаком приёмного), события', () => {
  const rows = familyRows(
    extractFamily(
      parseTree(
        ['0 @F10@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', '1 CHIL @I3@', '1 CHIL @I4@', '2 _FREL Adopted', '1 MARR', '2 DATE 5 MAY 1890'].join('\n')
      )[0]
    )
  );
  assert.equal(rows.fam.fam, 'F10');
  // Ссылки на людей хранятся номерами GRanDMA (как gm_persons.gm), без буквы I.
  assert.equal(rows.fam.husband, '1');
  assert.equal(rows.fam.wife, '2');
  assert.deepEqual(rows.children, [
    { child: '3', adopted: false },
    { child: '4', adopted: true }
  ]);
  assert.equal(rows.events[0].event_type, 'marriage');
  assert.equal(rows.events[0].date_original, '5 MAY 1890');
});

// ── Потоковое чтение: файл не грузится в память целиком ───────────────

test('readBlocks отдаёт записи по одной и декодирует Windows-1252', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gmref-'));
  try {
    const file = join(dir, 'x.ged');
    const text = ['0 HEAD', '1 CHAR ANSI', '0 @I1@ INDI', '1 NAME Hans /M\xfcller/', '0 @F1@ FAM', '1 HUSB @I1@', '0 TRLR', ''].join('\r\n');
    writeFileSync(file, Buffer.from(text, 'latin1'));
    const seen = [];
    const all = [];
    for await (const block of readBlocks(file)) {
      all.push(block.tag);
      if (block.pointer) seen.push([block.tag, block.pointer, block.node.children[0]?.value ?? null]);
    }
    assert.deepEqual(all, ['HEAD', 'INDI', 'FAM', 'TRLR']);
    assert.deepEqual(seen, [
      ['INDI', 'I1', 'Hans /M\xfcller/'],
      ['FAM', 'F1', '@I1@']
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('readBlocks отказывается от неизвестной кодировки', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gmref-'));
  try {
    const file = join(dir, 'x.ged');
    writeFileSync(file, '0 HEAD\n1 CHAR UNICODE\n0 @I1@ INDI\n');
    await assert.rejects(async () => {
      for await (const unused of readBlocks(file)) void unused;
    }, /CHAR/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── Закрытость и сохранность данных ──────────────────────────────────

test('роутер справочника смонтирован за requireUser и requireAdmin', () => {
  const mount = server.split('\n').find((l) => l.includes('grandmaRefRouter') && l.startsWith('app.use'));
  assert.ok(mount, 'grandmaRefRouter не смонтирован в server.js');
  assert.match(mount, /requireUser/);
  assert.match(mount, /requireAdmin/);
  assert.match(mount, /'\/api\/grandma-ref'/);
});

test('миграция 021 только добавляет: ни одной существующей таблицы не трогает', () => {
  const sql = migration.replace(/--.*$/gm, '');
  assert.doesNotMatch(sql, /\bdrop\s+(table|column|index)\b(?!\s+if\s+exists\s+gm_)/i);
  assert.doesNotMatch(sql, /\b(delete|truncate|update)\b/i);
  const altered = [...sql.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(\w+)/gi)].map((m) => m[1]);
  for (const table of altered) assert.match(table, /^gm_/, `миграция меняет чужую таблицу ${table}`);
  for (const table of [...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(\w+)/gi)].map((m) => m[1])) {
    assert.match(table, /^gm_/, `таблица ${table} без префикса gm_`);
  }
});

test('живые мягко удаляются: у людей и семей есть deleted_at, физического delete в роутере нет', () => {
  assert.match(migration, /gm_persons[\s\S]*deleted_at\s+timestamptz/);
  assert.match(migration, /gm_families[\s\S]*deleted_at\s+timestamptz/);
  assert.doesNotMatch(router, /delete\s+from/i);
  assert.match(router, /deleted_at\s*=\s*now\(\)/);
});

test('роутер читает только неудалённых и параметризует запросы', () => {
  assert.match(router, /deleted_at is null/);
  assert.doesNotMatch(router, /\$\{\s*req\./, 'ввод пользователя подставлен в SQL строкой');
});
