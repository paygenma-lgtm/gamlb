// Форма правки человека по образцу MyHeritage, этап А (решение владельца
// 03.10): пол и «жив/умер» — радиокнопками, данные смерти скрыты у живого,
// блок супругов с отношениями, датой и местом свадьбы.
//
// Запуск: node --test apps/web-tree/tests/edit-person.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const modal = readFileSync(new URL('../src/features/edit-person/ui/EditPersonModal.tsx', import.meta.url), 'utf8');
const relationshipApi = readFileSync(new URL('../src/entities/relationship/api/relationshipApi.ts', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');

test('пол — три радиокнопки: мужчина, женщина, неизвестно', () => {
  for (const value of ['male', 'female', 'unknown']) {
    assert.ok(modal.includes(`<input type="radio" value="${value}" {...register('sex')}`), `нет радиокнопки пола ${value}`);
  }
  assert.ok(!modal.includes("<select {...register('sex')}"), 'выпадающего списка пола больше нет');
});

test('жив / умер — радиокнопки; у живого поля смерти скрыты', () => {
  for (const value of ['living', 'deceased', 'unknown']) {
    assert.ok(modal.includes(`<input type="radio" value="${value}" {...register('livingStatus')}`), `нет радиокнопки ${value}`);
  }
  assert.ok(modal.includes("livingStatus !== 'living' ? ("), 'поля смерти показываются только не живому');
});

test('блок супругов: отношения, дата и место свадьбы — сохраняются через PATCH связи', () => {
  assert.match(relationshipApi, /export async function updateRelationship/, 'нет функции правки связи в клиенте');
  assert.match(relationshipApi, /method: 'PATCH'/);
  assert.match(modal, /updateRelationship\(/, 'форма не сохраняет браки');
  assert.match(modal, /Отношения/);
  assert.match(modal, /Дата свадьбы/);
  assert.match(modal, /Место бракосочетания/);
  assert.match(app, /<EditPersonModal[^>]*relationships=\{relationships\}/, 'форма не получает связи');
});
