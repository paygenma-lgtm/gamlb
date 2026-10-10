// Боковая панель человека: жена и дети (замечание владельца 10.10.2026, №11).
//
// Снимок владельца: панель Peter Martens 1961, вкладка «Обзор» — «в этой
// карточке должны быть жена и дети». На «Обзоре» под номером, полом,
// статусом и приватностью — супруги и дети, каждый — переход к его
// карточке; на «Связях» — тоже только супруги и дети (решение «5б»).
//
// Запуск: node --test apps/web-tree/tests/drawer-family.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const drawer = readFileSync(new URL('../src/widgets/person-drawer/ui/PersonDrawer.tsx', import.meta.url), 'utf8');
const between = (from, to) => drawer.slice(drawer.indexOf(from), drawer.indexOf(to, drawer.indexOf(from)));

test('«Обзор»: супруги и дети — после кнопки «Удалить из дерева», с отступом', () => {
  // Замечание владельца 10.10: «отступ после кнопки Удалить из дерева».
  const afterDelete = drawer.slice(drawer.indexOf('<DeletePersonButton'));
  const overview = afterDelete.slice(afterDelete.indexOf("active === 'overview'"));
  assert.ok(afterDelete.includes("active === 'overview'"), 'списки на «Обзоре» стоят после «Удалить из дерева»');
  assert.match(overview, /className="mt-6[^"]*"/, 'отступ после «Удалить из дерева»');
  assert.match(overview, /RelativeList title=\{t\('drawer\.spouses'\)\} ids=\{relatives\.spouses\}/, 'на «Обзоре» нет супругов');
  assert.match(overview, /RelativeList title=\{t\('drawer\.children'\)\} ids=\{relatives\.children\}/, 'на «Обзоре» нет детей');
});

test('«Связи»: только супруги и дети, родителей нет', () => {
  const relations = between("active === 'relations'", ': null}');
  assert.doesNotMatch(relations, /drawer\.parents/);
  assert.match(relations, /drawer\.spouses/);
  assert.match(relations, /drawer\.children/);
});
