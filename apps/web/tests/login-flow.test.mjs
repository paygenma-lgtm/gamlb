// Вход без зависания и белого экрана (замечание владельца 03.10, №4).
//
// После ввода пароля главная страница успевала дважды загрузить всё дерево
// (около 2800 человек) и построить старый виджет, которого никто не увидит:
// `goAfterLogin` всё равно уводит на /tree/ или /app. Отсюда несколько секунд
// зависания и белый экран. Проверка — по исходнику `apps/web/index.html`.
//
// Запуск: node --test apps/web/tests/login-flow.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('после входа страница не грузит виджет и сообщения, а сразу уходит дальше', () => {
  // Три пути входа: пароль, код из письма, Google. Ни один не перерисовывает
  // главную перед уходом — окно входа остаётся тёмным до самого перехода.
  assert.doesNotMatch(html, /applySession\(body\.user\)/, 'вход не должен строить главную перед уходом');
  const calls = html.match(/await goAfterLogin\(\)/g) ?? [];
  assert.equal(calls.length, 3, 'все три пути входа ведут через goAfterLogin');
});

test('есть ли в дереве люди — один человек по запросу, а не весь список', () => {
  const body = html.match(/async function goAfterLogin\(\) \{([\s\S]*?)\n\}/);
  assert.ok(body, 'нет goAfterLogin');
  assert.match(body[1], /\/people-list\?count=1/, 'достаточно одного человека');
  assert.match(body[1], /\.total/, 'решает число людей в ответе');
  assert.doesNotMatch(body[1], /'\/people'/, 'полный список людей при входе не грузится');
});
