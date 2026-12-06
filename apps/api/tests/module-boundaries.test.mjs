// Храповик границ модулей: чужие записи и чтения таблиц и чужие импорты в apps/api/src
// могут только убывать.
//
// Карта «файл → модуль» — fixtures/module-map.json, владельцы таблиц — ownership.json,
// уже существующие нарушения — fixtures/module-boundaries-baseline.json.
// Новый файл: добавить в карту. Новое нарушение: идти через интерфейс модуля-владельца
// (файл *Public.js), а не расширять базовую линию. Исправленное нарушение: убрать
// из базовой линии. Разбор текстовый: имена таблиц, собранные из переменных, он не видит.
//
// Запуск: node --test apps/api/tests/module-boundaries.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanBoundaries, readSources, loadMaps } from './helpers/moduleBoundaries.mjs';

const KINDS = ['foreignWrites', 'foreignReads', 'moduleImports'];

test('scanBoundaries: чужие запись, чтение и импорт находятся, свои и публичные — нет', () => {
  const found = scanBoundaries({
    sources: {
      'search.js': "// update users set\nimport a from './db.js';\nimport b from './store.js';\nimport c from './treePublic.js';\n"
        + "q('insert into users(id) values($1)'); q('delete from public.persons'); q('select 1 from search_jobs join persons p on true');",
      'store.js': "q('update users set name=$1'); q('select * from users');",
      'server.js': "import s from './search.js';",
      'db.js': '', 'treePublic.js': ''
    },
    moduleOf: { 'search.js': 'search', 'store.js': 'identity', 'server.js': 'infrastructure', 'db.js': 'infrastructure', 'treePublic.js': 'tree' },
    tables: { users: { owner: 'identity' }, persons: { owner: 'tree' }, search_jobs: { owner: 'search' } }
  });
  assert.deepEqual(found, {
    foreignWrites: ['search.js:persons', 'search.js:users'],
    foreignReads: ['search.js:persons'],
    moduleImports: ['search.js>store.js']
  });
});

const scanOne = (code) => scanBoundaries({
  sources: { 'search.js': code, 'store.js': '', 'db.js': '' },
  moduleOf: { 'search.js': 'search', 'store.js': 'identity', 'db.js': 'infrastructure' },
  tables: { users: { owner: 'identity' }, persons: { owner: 'tree' }, search_jobs: { owner: 'search' } }
});

test('scanBoundaries: импорт в любых кавычках', () => {
  for (const code of ['import b from "./store.js";', 'await import(`./store.js`);', "export * from './store.js';"]) {
    assert.deepEqual(scanOne(code).moduleImports, ['search.js>store.js'], code);
  }
});

test('scanBoundaries: прочие формы записи в чужую таблицу', () => {
  for (const code of ['truncate users', 'truncate table only public.users', 'truncate search_jobs, users', 'insert into "users"(id) values(1)',
    'update "public"."users" set id=1', 'merge into app.users u', 'copy users (id) from stdin']) {
    assert.deepEqual(scanOne(`q('${code}');`).foreignWrites, ['search.js:users'], code);
  }
});

test('scanBoundaries: вторая таблица через запятую и using', () => {
  for (const code of ['select 1 from search_jobs, users', 'select 1 from search_jobs as s, public.users u', 'delete from search_jobs using users']) {
    assert.deepEqual(scanOne(`q('${code}');`).foreignReads, ['search.js:users'], code);
  }
});

test('scanBoundaries: строка SQL со звёздочки читается, комментарии — нет', () => {
  assert.deepEqual(scanOne(['q(`select', ' * from users`);'].join('\n')).foreignReads, ['search.js:users']);
  const comments = ['/**', ' * update users', ' */', '  /* delete from persons */', '// select * from users', 'q("select 1");'].join('\n');
  assert.deepEqual(scanOne(comments), { foreignWrites: [], foreignReads: [], moduleImports: [] });
});

test('readSources: берёт .js, .mjs и .cjs', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'boundaries-'));
  try {
    for (const name of ['a.js', 'b.mjs', 'c.cjs', 'd.json']) await fs.writeFile(path.join(dir, name), name);
    assert.deepEqual(Object.keys(await readSources(pathToFileURL(dir + path.sep))).sort(), ['a.js', 'b.mjs', 'c.cjs']);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('у каждого файла src есть модуль из карты владения', async () => {
  const [sources, { moduleOf, modules }] = [await readSources(), await loadMaps()];
  assert.deepEqual(Object.keys(sources).filter((file) => !moduleOf[file]), [], 'добавьте файл в fixtures/module-map.json');
  assert.deepEqual([...new Set(Object.values(moduleOf))].filter((m) => !modules.includes(m)), []);
});

test('нет нарушений границ вне базовой линии', async () => {
  const { moduleOf, tables, baseline } = await loadMaps();
  const found = scanBoundaries({ sources: await readSources(), moduleOf, tables });
  for (const kind of KINDS) {
    assert.deepEqual(found[kind].filter((entry) => !baseline[kind].includes(entry)), [], `новые нарушения: ${kind}`);
  }
});

test('в базовой линии нет уже исправленных нарушений', async () => {
  const { moduleOf, tables, baseline } = await loadMaps();
  const found = scanBoundaries({ sources: await readSources(), moduleOf, tables });
  for (const kind of KINDS) {
    assert.deepEqual(baseline[kind].filter((entry) => !found[kind].includes(entry)), [], `уберите из базовой линии: ${kind}`);
  }
});
