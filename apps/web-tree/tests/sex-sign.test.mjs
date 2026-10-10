// Знак пола на карточке (решение владельца 10.10.2026): ♂ мужчинам, ♀
// женщинам, автоматически во всех шаблонах — и круглом («Древо», «Альбом»),
// и прямоугольных. У неизвестного пола и у скрытого живого знака нет.
//
// Запуск: node --test apps/web-tree/tests/sex-sign.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const node = readFileSync(new URL('../src/entities/person/ui/PersonNode.tsx', import.meta.url), 'utf8');

test('знак стоит после имени в круглом и в прямоугольном шаблоне', () => {
  const uses = node.split('<SexSign person={person} />').length - 1;
  assert.equal(uses, 2, 'знак должен быть в обеих ветках вывода имени');
  assert.match(node, /\{name\}\s*<SexSign person=\{person\} \/>/);
});

test('♂ — мужчинам, ♀ — женщинам, иначе ничего; скрытым — ничего', () => {
  const body = node.slice(node.indexOf('function SexSign'));
  assert.match(body, /sex === 'male' \? '\u2642'/);
  assert.match(body, /sex === 'female' \? '\u2640'/);
  assert.match(body, /if \(!sign \|\| person\.privacyMasked\) return null;/);
});
