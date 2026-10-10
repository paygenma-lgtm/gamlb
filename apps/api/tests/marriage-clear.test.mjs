// Дата и место свадьбы очищаются до пустоты (план работ, раздел 6; найдено
// 03.10). Владелец стёр в форме дату и место — после сохранения их нет ни у
// связи, ни у события «брак»: прежде пустые значения событие не трогали,
// и старая дата оставалась в событиях семьи.
//
// База не нужна: клиент транзакции подменяется записью запросов.
//
// Запуск: node --test apps/api/tests/marriage-clear.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { syncMarriageEvent } from '../src/familyProjection.js';

/** Клиент, который отвечает: семья найдена, событие «брак» уже есть. */
function fakeClient({ eventExists }) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('from family_members')) return { rows: [{ family_id: 'fam1' }] };
      if (sql.includes("event_type='marriage' limit 1")) return { rows: eventExists ? [{ id: 'ev1' }] : [] };
      return { rows: [] };
    }
  };
}

const SPOUSES = { relation_type: 'spouse', tree_id: 't1', from_person_id: 'johann', to_person_id: 'alexandra' };

test('дата и место стёрты — событие «брак» очищается, а не остаётся со старой датой', async () => {
  const c = fakeClient({ eventExists: true });
  await syncMarriageEvent(c, { ...SPOUSES, marriage_date: null, marriage_place: null });
  const update = c.calls.find((call) => call.sql.includes('update events'));
  assert.ok(update, 'событие обновляется');
  assert.deepEqual(update.params.slice(0, 2), [null, null], 'дата и место события — пустые');
  assert.ok(!/coalesce/i.test(update.sql), 'старые значения не подставляются');
});

test('стёрта только дата — место остаётся, дата пустая', async () => {
  const c = fakeClient({ eventExists: true });
  await syncMarriageEvent(c, { ...SPOUSES, marriage_date: '', marriage_place: 'Budenovka' });
  const update = c.calls.find((call) => call.sql.includes('update events'));
  assert.deepEqual(update.params.slice(0, 2), [null, 'Budenovka']);
});

test('без даты и места и без события — ничего не создаётся', async () => {
  const c = fakeClient({ eventExists: false });
  await syncMarriageEvent(c, { ...SPOUSES, marriage_date: null, marriage_place: null });
  assert.ok(!c.calls.some((call) => /insert into events/.test(call.sql)), 'пустое событие не заводится');
});

test('PATCH связи: пустая строка очищает дату и место, непереданное поле не трогается', () => {
  const source = readFileSync(new URL('../src/genealogy.js', import.meta.url), 'utf8');
  const start = source.indexOf("router.patch('/trees/:treeId/relationships/:relationshipId'");
  const body = source.slice(start, source.indexOf('router.', start + 10));
  assert.ok(!/marriage_date\s*=\s*coalesce/.test(body), 'дата свадьбы без coalesce');
  assert.ok(!/marriage_place\s*=\s*coalesce/.test(body), 'место свадьбы без coalesce');
  assert.ok(/nullif\(\$\d+,\s*''\)/.test(body), 'пустая строка записывается как пусто (null)');
});
