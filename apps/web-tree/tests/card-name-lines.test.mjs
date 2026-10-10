// Фамилия под именем на прямоугольной карточке (замечание владельца 11.10.2026,
// образец — MyHeritage: «Johann Peter» первой строкой, «Martens» второй).
// Круглый шаблон («Альбом») остаётся как был: имя одной подписью под фото.
//
// Запуск: node --test apps/web-tree/tests/card-name-lines.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { cardNameParts } = await import('../src/entities/person/model/mappers.ts');
const { RECT_CARD_DESIGN } = await import('../src/entities/person/model/displaySettings.ts');
const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');

const LABELS = { noName: 'Без имени', hidden: '<Скрыто>' };
const person = (patch) => ({ givenName: '', surname: '', privacyMasked: false, ...patch });

test('имя — первой строкой, фамилия — второй', () => {
  assert.deepEqual(cardNameParts(person({ givenName: 'Johann', surname: 'Martens' }), LABELS), { first: 'Johann', last: 'Martens' });
  assert.deepEqual(cardNameParts(person({ givenName: 'Heinrich Jacob', surname: 'Martens' }), LABELS), { first: 'Heinrich Jacob', last: 'Martens' });
});

test('только имя — одна строка; только фамилия — она сама первая строка; ничего — «Без имени»', () => {
  assert.deepEqual(cardNameParts(person({ givenName: 'Gennadi' }), LABELS), { first: 'Gennadi', last: '' });
  assert.deepEqual(cardNameParts(person({ surname: 'Martens' }), LABELS), { first: 'Martens', last: '' });
  assert.deepEqual(cardNameParts(person({}), LABELS), { first: 'Без имени', last: '' });
});

test('скрытый живой остаётся одной строкой «<Скрыто> Фамилия (девичья)»', () => {
  const hidden = person({ privacyMasked: true, surname: 'Fott', maidenName: 'Voth' });
  assert.deepEqual(cardNameParts(hidden, LABELS), { first: '<Скрыто> Fott (Voth)', last: '' });
});

test('на прямоугольной карточке фамилия начинается с новой строки под именем; всего не больше трёх строк, знак пола — в конце', () => {
  assert.match(node, /cardNameParts\(person,/);
  assert.match(node, /<div className="line-clamp-3 break-words text-\[13px\] font-medium leading-tight">\s*\{cardName\.first\}\s*\{cardName\.last \? \(\s*<>\s*<br \/>\{cardName\.last\}\s*<\/>\s*\) : null\}\s*<SexSign person=\{person\} \/>/);
});

test('круглый шаблон не тронут: имя одной подписью и знак пола после него', () => {
  assert.match(node, /\{name\}\s*<SexSign person=\{person\} \/>/);
});

test('три строки имени и фамилии вместе и два ряда дат помещаются в обычную карточку', () => {
  const need = 8 + 3 * 16.25 + 2 * 13.75;
  assert.ok(RECT_CARD_DESIGN.standard.height >= need, `нужно ${need}, есть ${RECT_CARD_DESIGN.standard.height}`);
});
