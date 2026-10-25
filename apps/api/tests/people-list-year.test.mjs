// Фильтры по году рождения: год «0000» (его сохраняет parseDate как date_original при
// пустом date_from) не должен попадать в to_date — он считается «года нет».
// Подставная база записывает текст запросов; PostgreSQL не запускается.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readPeopleList } from '../src/peopleList.js';

function recorder() {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      // Массив параметров потом дополняется (count, offset): сохраняем копию на момент вызова.
      calls.push({ sql, params: params.slice() });
      return { rows: /count\(\*\)::int as total/.test(sql) ? [{ total: 0 }] : [] };
    }
  };
}

const base = { count: 25, offset: 0, sort: 'surname', order: 'asc' };
const GUARDED = /to_date\(nullif\(substring\(b\.date_original from '\\d\{4\}'\), '0000'\), 'YYYY'\)/;

test('birthFrom: запасной год из текста защищён от «0000»', async () => {
  const db = recorder();
  await readPeopleList(db, 'tree-1', true, { ...base, birthFrom: 1800 });
  const sql = db.calls[0].sql;
  assert.match(sql, GUARDED);
  assert.ok(!/to_date\(substring\(/.test(sql), 'остался to_date без защиты');
  assert.match(sql, /make_date\(\$3::int, 1, 1\)/);
  assert.deepEqual(db.calls[0].params, ['tree-1', true, 1800]);
});

test('birthTo: запасной год из текста защищён от «0000»', async () => {
  const db = recorder();
  await readPeopleList(db, 'tree-1', true, { ...base, birthTo: 1900 });
  const sql = db.calls[0].sql;
  assert.match(sql, GUARDED);
  assert.ok(!/to_date\(substring\(/.test(sql), 'остался to_date без защиты');
  assert.match(sql, /make_date\(\$3::int, 12, 31\)/);
  assert.deepEqual(db.calls[0].params, ['tree-1', true, 1900]);
});

test('оба фильтра: номера параметров идут подряд и не сдвинуты', async () => {
  const db = recorder();
  await readPeopleList(db, 'tree-1', true, { ...base, birthFrom: 1800, birthTo: 1900 });
  const sql = db.calls[0].sql;
  assert.match(sql, /make_date\(\$3::int, 1, 1\)/);
  assert.match(sql, /make_date\(\$4::int, 12, 31\)/);
  assert.deepEqual(db.calls[0].params, ['tree-1', true, 1800, 1900]);
});

test('без фильтров по году защита в запрос не добавляется', async () => {
  const db = recorder();
  await readPeopleList(db, 'tree-1', true, { ...base });
  assert.ok(!/to_date\(/.test(db.calls[0].sql));
});
