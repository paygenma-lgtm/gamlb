// Раздел ДНК по замечаниям владельца 28.10.2026: список наборов с владельцами на «Обзоре», без кнопок
// «Добавить ДНК-тест» вне «Управления наборами» и «Добавить ДНК-совпадение», без всплывающего окна совпадения,
// совпадения по группам родства, «Переход к дереву» ведёт в дерево, строка «По дереву / По ДНК» в сравнении.
// Тест читает исходники, как cabinet-tabs.test.mjs. Запуск: node --test apps/web/tests/dna-ui-pass.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file) => fs.readFile(path.join(SRC, file), 'utf8');

test('кнопка «Добавить ДНК-тест» в шапке только в «Управлении наборами»', async () => {
  const view = await read('features/dna/DnaView.jsx');
  assert.match(view, /action=\{\(mode \|\| tab\) === 'kits' \? <Button onClick=\{\(\) => setShowAdd\(true\)\}>/);
});

test('кнопки и форма ручного добавления совпадения убраны, подпись пустого списка не зовёт добавлять', async () => {
  const view = await read('features/dna/DnaView.jsx');
  assert.doesNotMatch(view, /AddDnaMatchModal|addMatchFor|b-add-match/);
  assert.doesNotMatch(view, /t\('et-match'\)/, 'старая подпись «Добавьте совпадение» не используется');
  assert.match(view, /t\('dna-no-matches-text'\)/);
});

test('всплывающее окно совпадения убрано, вместо него карточка «вы и совпавший» под строкой', async () => {
  const view = await read('features/dna/DnaView.jsx');
  assert.doesNotMatch(view, /DnaMatchDetail|matchDetail|setMatchDetail/);
  assert.match(view, /openMatchId === m\.id && <div className="dna-compare-card">/);
  assert.match(view, /dna-compare-you/);
  assert.match(view, /dna-probable-rel/);
  const card = view.slice(view.indexOf('dna-compare-card">'), view.indexOf('</React.Fragment>', view.indexOf('dna-compare-card">')));
  assert.doesNotMatch(card, /shared_segments|largest_segment_cm|age_range|shared_cm/, 'в карточке нет сегментов, возраста и сантиморганов');
});

test('«Обзор»: блок загруженных наборов с владельцем, компанией, совпадениями и гаплогруппами Y и mt', async () => {
  const view = await read('features/dna/DnaView.jsx');
  assert.match(view, /t\('dna-kits-title'\)/);
  assert.match(view, /ownerName\(p\) \|\| t\('dna-owner-unknown'\)/);
  assert.match(view, /p\.y_haplogroup \|\| p\.mt_haplogroup/);
  assert.match(view, /dna-kit-sharing-on/);
});

test('совпадения сгруппированы по родству, пометка «новое» при открытии сохранена', async () => {
  const view = await read('features/dna/DnaView.jsx');
  assert.match(view, /groupMatches\(sortedMatches\)/);
  assert.match(view, /dna-group-' \+ g\.group/);
  assert.match(view, /viewed: true/);
});

test('«Переход к дереву» открывает дерево на человеке, для чужого — запрос доступа; без раскрытия кнопки нет', async () => {
  const view = await read('features/dna/DnaView.jsx');
  assert.match(view, /'\/tree\/' \+ treeId \+ '\?person=' \+ encodeURIComponent\(m\.matched_person_id\)/);
  assert.doesNotMatch(view, /onNavigate\('persons', m\.matched_person_id\)/, 'на список «Все родственники» больше не ведёт');
  assert.match(view, /if \(!m\.matched_tree_id\) return null;/);
  assert.match(view, /'\/trees\/' \+ m\.matched_tree_id \+ '\/join-requests'/);
  assert.match(view, /dna-request-access-note/, 'написано, что запрос на всё дерево');
});

test('сравнение: строки «По дереву» и «По ДНК», вердикт, один и тот же человек', async () => {
  const tools = await read('features/dna/DnaWorkspace.jsx');
  assert.match(tools, /t\('dna-by-tree'\)/);
  assert.match(tools, /t\('dna-by-dna'\)/);
  assert.match(tools, /compareVerdict\(result\)/);
  assert.match(tools, /result\.samePerson \? t\('dna-same-person'\)/);
});

test('новые ключи есть во всех языках (словарь dnaTexts) и стили заданы', async () => {
  const texts = await read('features/dna/dnaTexts.js');
  for (const key of [
    'dna-group-parents-children', 'dna-group-siblings', 'dna-group-close', 'dna-group-cousin1', 'dna-group-cousin2', 'dna-group-distant', 'dna-group-other',
    'dna-no-matches-text', 'dna-kits-title', 'dna-owner-unknown', 'dna-kit-sharing-on', 'dna-kit-sharing-off', 'dna-compare-you', 'dna-close-match',
    'dna-request-access', 'dna-request-access-note', 'dna-request-sent', 'dna-by-tree', 'dna-by-dna',
    'dna-verdict-agree', 'dna-verdict-disagree', 'dna-verdict-unknown', 'dna-same-person', 'dna-full-genome', 'dna-tree-unlinked'
  ]) assert.equal(texts.split(`'${key}':`).length - 1, 1, `ключ ${key} должен быть в словаре один раз (три языка в массиве проверяет dna-workspace.test.mjs)`);
  const css = await read('features/dna/dna-workspace.css');
  for (const cls of ['.dna-group-title', '.dna-compare-card', '.dna-compare-side', '.dna-compare-mid', '.dna-relation-summary']) assert.ok(css.includes(cls), cls);
});
