// Даты на карточке в два ряда, как у MyHeritage (замечание владельца 10.10.2026
// со снимками: «посмотри, как у них расположены даты и в каком формате —
// сделай как у них, в два ряда»). Образец: «✻ 28 янв 1869» / «✝ 18 окт 1942»
// (крестик у смерти — команда владельца 10.10 «поменять на крестик»).
// Тем же замечанием: «сделай все линии тоньше» — у MyHeritage линии 1 px
// (`docs/GAMLB-myheritage-drevo_*.md`, раздел 8), у нас было 2.
//
// Запуск: node --test apps/web-tree/tests/card-dates-rows.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { formatCardDate, monthKey } = await import('../src/entities/person/model/cardDate.ts');
const { DICTIONARIES } = await import('../src/shared/i18n/index.ts');

const ru = (key) => DICTIONARIES.ru[key] ?? key;
const de = (key) => DICTIONARIES.de[key] ?? key;
const en = (key) => DICTIONARIES.en[key] ?? key;

test('дата как у MyHeritage: день без нуля, месяц словом на языке экрана, год', () => {
  assert.equal(formatCardDate('28 JAN 1869', ru), '28 янв 1869');
  assert.equal(formatCardDate('28.01.1869', ru), '28 янв 1869');
  assert.equal(formatCardDate('18 OCT 1942', ru), '18 окт 1942');
  assert.equal(formatCardDate('28 JAN 1869', de), '28 Jan 1869');
  assert.equal(formatCardDate('4 DEC 2025', en), '4 Dec 2025');
  assert.equal(formatCardDate('01.1869', ru), 'янв 1869');
  assert.equal(formatCardDate('1933', ru), '1933');
  assert.equal(formatCardDate('', ru), '');
  assert.equal(formatCardDate(undefined, ru), '');
});

test('что не разбирается — показывается как записано, ничего не теряется', () => {
  assert.equal(formatCardDate('BET 1945 AND 1949', ru), 'BET 1945 AND 1949');
  assert.equal(formatCardDate('около 1864', ru), 'около 1864');
});

test('названия месяцев есть во всех словарях', () => {
  for (const lang of ['de', 'en', 'ru']) {
    for (let month = 1; month <= 12; month += 1) {
      assert.ok(DICTIONARIES[lang][monthKey(month)], `${lang}: ${monthKey(month)}`);
    }
    assert.ok(DICTIONARIES[lang]['card.born'], `${lang}: card.born`);
    assert.ok(DICTIONARIES[lang]['card.died'], `${lang}: card.died`);
  }
});

test('карточка рисует рождение и смерть двумя рядами со значками', () => {
  const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  assert.match(node, /formatCardDate\(person\.birthDate, t\)/);
  assert.match(node, /formatCardDate\(person\.deathDate, t\)/);
  assert.match(node, /BIRTH_SIGN/);
  assert.match(node, /DEATH_SIGN/);
  // Ряды в крупном масштабе; при отдалении — прежняя строка одних годов.
  assert.match(node, /card-dates-full/);
  assert.match(node, /card-dates-years/);
});

test('шрифт карточки мельче и тоньше: имя 13 px вес 400, даты 11 px вес 300', () => {
  // Замечание владельца 10.10: «уменьши шрифт в карточках, сделай его не
  // жирным или не сильно жирным»; 11.10: «меняй шрифт по толщине» — имя было
  // весом 500, стало обычным 400.
  const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  assert.match(node, /break-words text-\[13px\] font-normal leading-tight/);
  assert.doesNotMatch(node, /line-clamp-3 break-words text-\[13px\] font-medium/);
  assert.doesNotMatch(node, /text-sm font-semibold/);
  // Даты тоньше и мельче имени (владелец 10.10): 11 px, вес 300.
  assert.match(node, /card-dates-full text-\[11px\] font-light/);
  assert.match(node, /card-dates-years truncate text-\[11px\] font-light/);
});

test('места рождения на карточке нет, переключателя «Место рождения» в меню вида нет', () => {
  // Решение владельца 10.10: «не стоит показывать место рождения в карточках».
  const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
  // В разметке места нет; в подсчёте заполненности профиля оно остаётся.
  assert.doesNotMatch(node, /\{person\.birthPlace\}/);
  assert.doesNotMatch(node, /showBirthPlace/);
  const toolbar = readFileSync(new URL('../src/widgets/tree-toolbar/ui/TreeToolbar.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(toolbar, /showBirthPlace/);
  for (const lang of ['de', 'en', 'ru']) assert.equal(DICTIONARIES[lang]['display.birthPlace'], undefined, lang);
});

test('линии древа — 1 px, как у MyHeritage', () => {
  const canvas = readFileSync(new URL('../src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url), 'utf8');
  assert.match(canvas, /const EDGE_STYLE = \{[\s\S]*?strokeWidth: 1,/);
});
