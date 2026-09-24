// Даты на карточке: полные при приближении, одни годы при отдалении.
//
// Решение владельца 24.09. Подписи обе рисуются сразу, а выбирает между ними
// CSS по классу масштаба — так вращение колеса не перерисовывает дерево.
// Здесь проверяется обе половины: извлечение года из исходного текста даты
// и то, что правила показа не разошлись с разметкой карточки.
//
// Тонкость: в базе лежит `date_original` — не разобранная дата, а то, что
// ввёл человек: «12.03.1909», «1909-03-12», «около 1864». Год берётся первым
// четырёхзначным числом, и непохожая на дату строка остаётся как есть.
//
// Запуск: node --test apps/web-tree/tests/card-dates.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { lifeSpan, lifeYears, yearOf } = await import('../src/entities/person/model/mappers.ts');

const personNode = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');
const treeCanvas = readFileSync(new URL('../src/widgets/tree-canvas/ui/TreeCanvas.tsx', import.meta.url), 'utf8');
const indexCss = readFileSync(new URL('../src/app/styles/index.css', import.meta.url), 'utf8');

/** Человек с одними датами: остальным полям карточка подписи не отдаёт. */
function person(birthDate, deathDate) {
  return {
    ...(birthDate === undefined ? {} : { birthDate }),
    ...(deathDate === undefined ? {} : { deathDate })
  };
}

test('год берётся из даты в любом виде, в каком её ввели', () => {
  assert.equal(yearOf('12.03.1909'), '1909');
  assert.equal(yearOf('1909-03-12'), '1909');
  assert.equal(yearOf('около 1864'), '1864');
  assert.equal(yearOf('между 1880 и 1885'), '1880');
  assert.equal(yearOf('1966'), '1966');
  assert.equal(yearOf(undefined), '');
});

test('непохожая на дату строка остаётся как есть, а не пропадает', () => {
  // Лучше показать введённое, чем пустоту: это данные владельца дерева.
  assert.equal(yearOf('неизвестно'), 'неизвестно');
});

test('годы жизни короткой строкой', () => {
  assert.equal(lifeYears(person('12.03.1909', '04.07.1979')), '1909 – 1979');
  assert.equal(lifeYears(person('12.03.1909')), '1909');
  assert.equal(lifeYears(person(undefined, '04.07.1979')), '1979');
  assert.equal(lifeYears(person()), '');
});

test('полная подпись остаётся прежней — её показывают панель и список персон', () => {
  assert.equal(lifeSpan(person('12.03.1909', '04.07.1979')), '12.03.1909 – 04.07.1979');
});

test('когда в базе и так один год, вторая подпись не рисуется', () => {
  // Тогда `lifeSpan` и `lifeYears` совпадают, и карточка ставит подпись,
  // видимую на любом масштабе (`card-dates-always`).
  const onlyYears = person('1909', '1979');
  assert.equal(lifeSpan(onlyYears), lifeYears(onlyYears));
  assert.match(personNode, /card-dates-always/);
});

test('карточка рисует обе подписи, а показывает одну — по классу масштаба', () => {
  assert.match(personNode, /card-dates-full/);
  assert.match(personNode, /card-dates-years/);

  // Порог и класс живут в холсте: React при вращении колеса не участвует.
  const threshold = treeCanvas.match(/const DATES_FULL_ZOOM = (\d+(?:\.\d+)?);/);
  assert.ok(threshold, 'в холсте нет порога масштаба для дат');
  assert.ok(Number(threshold[1]) > 0 && Number(threshold[1]) < 2, 'порог вне пределов масштаба холста');
  assert.match(treeCanvas, /classList\.toggle\('tree-zoom-near', zoom >= DATES_FULL_ZOOM\)/);
  assert.match(treeCanvas, /onMove=\{handleMove\}/);

  // Правила показа: без класса — годы, с классом — полные даты.
  assert.match(indexCss, /\.card-dates-full\s*\{\s*display:\s*none;\s*\}/);
  assert.match(indexCss, /\.tree-zoom-near \.card-dates-full\s*\{[\s\S]*?display:\s*block;/);
  assert.match(indexCss, /\.tree-zoom-near \.card-dates-years\s*\{\s*display:\s*none;\s*\}/);
});
