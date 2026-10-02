// Сквозной номер персоны обязан доезжать от API до карточки.
//
// Тонкость, из-за которой нужен отдельный тест: колонка persons.number —
// bigint, а драйвер pg отдаёт bigint строкой, чтобы не потерять точность за
// пределами Number.MAX_SAFE_INTEGER. Если маппер начнёт класть строку в поле
// типа number, TypeScript этого не заметит (данные приходят извне), а в
// интерфейсе сравнение number > 0 тихо соврёт.
//
// Модуль на TypeScript импортируется напрямую: node 22 снимает типы сам,
// а в mappers.ts все импорты типов помечены `import type` и стираются.
//
// Запуск: node --test apps/web-tree/tests/person-mapper.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { toPerson, toPersonNumber } = await import('../src/entities/person/model/mappers.ts');

/** Строка API в том виде, в каком её отдаёт GET /trees/:treeId/people. */
function makeDto(extra) {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    number: '42',
    tree_id: '22222222-2222-2222-2222-222222222222',
    living_status: 'living',
    privacy_status: 'tree_members',
    sex: 'male',
    avatar_document_id: null,
    avatar_offset_x: null,
    avatar_offset_y: null,
    avatar_scale: null,
    created_at: '2026-09-18T00:00:00.000Z',
    given_name: 'Иоганн',
    surname: 'Мартенс',
    maiden_name: null,
    birth_date: '1939',
    birth_date_precision: 'exact',
    birth_place: null,
    death_date: null,
    death_place: null,
    ...extra
  };
}

test('номер-строка от драйвера pg становится числом', () => {
  assert.equal(toPersonNumber('42'), 42);
  assert.equal(typeof toPersonNumber('42'), 'number');
});

test('номер-число остаётся числом', () => {
  assert.equal(toPersonNumber(7), 7);
});

test('отсутствующий или испорченный номер даёт ноль, а не NaN', () => {
  assert.equal(toPersonNumber(null), 0);
  assert.equal(toPersonNumber(undefined), 0);
  assert.equal(toPersonNumber(''), 0);
  assert.equal(toPersonNumber('не число'), 0);
  assert.equal(toPersonNumber(Number.NaN), 0);
});

test('номер попадает в доменную модель персоны', () => {
  const person = toPerson(makeDto());
  assert.equal(person.number, 42);
  assert.equal(typeof person.number, 'number');
});

test('персона без номера не ломает карточку', () => {
  const person = toPerson(makeDto({ number: null }));
  assert.equal(person.number, 0, 'ноль читается интерфейсом как «номер не присвоен»');
});

test('остальные поля маппера не задеты', () => {
  const person = toPerson(makeDto());
  assert.equal(person.id, '11111111-1111-1111-1111-111111111111');
  assert.equal(person.fullName, 'Иоганн Мартенс');
  assert.equal(person.sex, 'male');
  assert.equal(person.livingStatus, 'living');
  assert.equal(person.birthDate, '1939');
});

// ── Кадрирование аватара (2Б) ─────────────────────────────────────────────
// В базе это проценты: середина кадра — 50, масштаб без увеличения — 100
// (schema.sql, `alter table persons add column ... default 50/100`). Прежние
// значения по умолчанию 0/0/1 означали левый верхний угол и уменьшение в сто
// раз, то есть фотография в карточке выглядела бы иначе, чем в виджете.

test('кадрирование аватара приходит в процентах, как в базе', () => {
  const person = toPerson(makeDto({ avatar_offset_x: 30, avatar_offset_y: 70, avatar_scale: 120 }));
  assert.deepEqual(person.avatar, { offsetX: 30, offsetY: 70, scale: 120 });
});

test('без кадрирования берётся середина кадра и масштаб 100', () => {
  const person = toPerson(makeDto({}));
  assert.deepEqual(person.avatar, { offsetX: 50, offsetY: 50, scale: 100 });
});

// ── Живой человек, скрытый от участника дерева (задача 2б) ─────────────────
// Решение владельца 02.10 (образец Ancestry): сервер отдаёт участнику у живого
// только фамилию, девичью фамилию и пометку privacyMasked. Экран показывает
// «<Скрыто> Фамилия (девичья)» — а не «Без имени», как было бы, потеряй
// маппер эту пометку.

const LABELS = { noName: 'Без имени', hidden: '<Скрыто>' };

test('пометка privacyMasked доходит от API до карточки', () => {
  const masked = toPerson(makeDto({ given_name: null, sex: null, birth_date: null, privacyMasked: true }));
  assert.equal(masked.privacyMasked, true);
  const open = toPerson(makeDto({}));
  assert.equal(open.privacyMasked, undefined);
});

test('скрытый: «<Скрыто> Фамилия (девичья)»', async () => {
  const { shownName } = await import('../src/entities/person/model/mappers.ts');
  const masked = toPerson(makeDto({ given_name: null, surname: 'Fott', maiden_name: 'Voth', privacyMasked: true }));
  assert.equal(shownName(masked, LABELS), '<Скрыто> Fott (Voth)');
  const noMaiden = toPerson(makeDto({ given_name: null, surname: 'Kinast', privacyMasked: true }));
  assert.equal(shownName(noMaiden, LABELS), '<Скрыто> Kinast');
  const noSurname = toPerson(makeDto({ given_name: null, surname: null, privacyMasked: true }));
  assert.equal(shownName(noSurname, LABELS), '<Скрыто>');
});

test('открытый человек — как раньше: полное имя или «Без имени»', async () => {
  const { shownName } = await import('../src/entities/person/model/mappers.ts');
  assert.equal(shownName(toPerson(makeDto({})), LABELS), 'Иоганн Мартенс');
  assert.equal(shownName(toPerson(makeDto({ given_name: null, surname: null })), LABELS), 'Без имени');
});
