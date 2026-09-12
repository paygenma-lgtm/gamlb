// GEDCOM: экспорт и импорт.
//
// 12.09.2026 экспорт и импорт GEDCOM отвечали 500: genealogy.js звал
// parseGedcom/exportGedcom, но не импортировал их из gedcom.js. Первый тест
// закрывает именно эту дыру — по исходнику, без базы. Остальные проверяют
// сами функции на чистых данных. Запускается на хосте.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { parseGedcom, exportGedcom } from '../src/gedcom.js';

const genealogySource = await fs.readFile(fileURLToPath(new URL('../src/genealogy.js', import.meta.url)), 'utf8');

test('genealogy.js импортирует parseGedcom и exportGedcom из gedcom.js', () => {
  const imports = genealogySource.match(/^import\s*\{([^}]*)\}\s*from\s*'\.\/gedcom\.js';/m);
  assert.ok(imports, "нет строки import { … } from './gedcom.js'");
  const names = imports[1].split(',').map(s => s.trim());
  assert.ok(names.includes('parseGedcom'), 'parseGedcom не импортирован');
  assert.ok(names.includes('exportGedcom'), 'exportGedcom не импортирован');
});

test('genealogy.js использует обе функции — иначе тест выше бессмыслен', () => {
  assert.ok(/parseGedcom\(/.test(genealogySource));
  assert.ok(/exportGedcom\(/.test(genealogySource));
});

test('exportGedcom: люди и семьи, обязательные HEAD и TRLR', () => {
  const text = exportGedcom({
    people: [
      { id: 'p1', given_name: 'Пётр', surname: 'Тестов', birth_date: '1911', birth_place: 'Хортица' },
      { id: 'p2', given_name: 'Анна', surname: null, birth_date: null, birth_place: null }
    ],
    families: [{ id: 'f1', partners: ['p1', 'p2'], children: [], marriage_date: '1935', marriage_place: null }]
  });
  const lines = text.split('\r\n');
  assert.equal(lines[0], '0 HEAD');
  assert.ok(lines.includes('0 @p1@ INDI'));
  assert.ok(lines.includes('1 NAME Пётр /Тестов/'));
  assert.ok(lines.includes('1 NAME Анна //'), 'пустая фамилия — пустые слэши, не "null"');
  assert.ok(lines.includes('2 PLAC Хортица'));
  assert.ok(lines.includes('0 @f1@ FAM'));
  assert.ok(lines.includes('1 HUSB @p1@'));
  assert.ok(lines.includes('1 WIFE @p2@'));
  assert.ok(lines.includes('2 DATE 1935'));
  assert.equal(lines.at(-2), '0 TRLR');
  assert.equal(lines.at(-1), '');
});

test('exportGedcom без семей не падает', () => {
  const text = exportGedcom({ people: [], families: undefined });
  assert.ok(text.startsWith('0 HEAD'));
  assert.ok(text.includes('0 TRLR'));
});

test('parseGedcom читает то, что выдал exportGedcom', () => {
  const text = exportGedcom({
    people: [{ id: 'p1', given_name: 'Пётр', surname: 'Тестов', birth_date: '1911', birth_place: null }],
    families: []
  });
  const parsed = parseGedcom(text);
  assert.ok(parsed, 'parseGedcom вернул пусто');
  const asText = JSON.stringify(parsed);
  assert.ok(asText.includes('Пётр'), 'имя потеряно при разборе');
  assert.ok(asText.includes('Тестов'), 'фамилия потеряна при разборе');
});

test('parseGedcom: идентификаторы записей без хвостовых пробелов, семья находит своих людей', () => {
  const text = ['0 HEAD', '0 @I1@ INDI', '1 NAME Пётр /Тестов/', '0 @I2@ INDI', '1 NAME Анна /Тестова/',
    '0 @F1@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', '0 TRLR'].join('\r\n');
  const parsed = parseGedcom(text);
  assert.deepEqual(parsed.people.map((p) => p.gedcomId), ['I1', 'I2']);
  assert.equal(parsed.families.length, 1);
  assert.equal(parsed.families[0].husband, 'I1');
  assert.equal(parsed.families[0].wife, 'I2');
  const ids = new Set(parsed.people.map((p) => p.gedcomId));
  assert.ok(ids.has(parsed.families[0].husband) && ids.has(parsed.families[0].wife), 'HUSB/WIFE должны совпадать с gedcomId людей');
});
