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

test('сравнение открывается отдельной страницей совпадения, а не раскрытием под строкой (решение владельца 05.11.2026)', async () => {
  const view = await read('features/dna/DnaView.jsx');
  const pages = await read('features/dna/DnaMatchViews.jsx');
  assert.doesNotMatch(view, /DnaMatchDetail|matchDetail|setMatchDetail|openMatchId/);
  assert.doesNotMatch(view + pages, /openMatchId === m\.id && <div className="dna-compare-card">/);
  assert.match(view, /<DnaMatchComparePage /);
  assert.match(view, /compareMatch/);
  assert.match(pages, /dna-compare-you/);
  assert.match(pages, /dna-probable-rel/);
  // сегменты и хромосомы показываются только для своего набора, у чужого — одна строка о том, что они закрыты
  assert.match(pages, /const own = match\.in_my_tree && match\.matched_profile_id;/);
  assert.match(pages, /\{own && state\.result && <CompareResult /);
  assert.match(pages, /\{!own && <p className="dna-explanation">\{t\('dna-compare-foreign-note'\)\}<\/p>\}/);
});

test('«Обзор»: блок загруженных наборов с владельцем, компанией, совпадениями и гаплогруппами Y и mt', async () => {
  const view = await read('features/dna/DnaView.jsx');
  assert.match(view, /t\('dna-kits-title'\)/);
  assert.match(view, /ownerName\(p\) \|\| t\('dna-owner-unknown'\)/);
  assert.match(view, /p\.y_haplogroup && 'Y ' \+ p\.y_haplogroup/);
  assert.match(view, /p\.mt_haplogroup && 'mt ' \+ p\.mt_haplogroup/);
  assert.match(view, /dna-kit-sharing-on/);
  assert.match(view, /<DnaOverviewPanel /);
});

test('совпадения: фильтр по группам родства с числом, страницы с сервера, пометка «новое» при открытии сохранена', async () => {
  const pages = await read('features/dna/DnaMatchViews.jsx');
  assert.match(pages, /RELATION_GROUPS\.filter\(g => data\.groups\[g\] > 0\)/);
  assert.match(pages, /'dna-group-' \+ g/);
  assert.match(pages, /viewed: true/);
  assert.match(pages, /matchesPath\(treeId, profileId, params\)/);
  assert.match(pages, /<Pager total=\{data\.total\}/);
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
  const result = await read('features/dna/DnaCompareResult.jsx');
  assert.match(result, /t\('dna-by-tree'\)/);
  assert.match(result, /t\('dna-by-dna'\)/);
  assert.match(result, /compareVerdict\(result\)/);
  assert.match(result, /result\.samePerson \? t\('dna-same-person'\)/);
  const tools = await read('features/dna/DnaWorkspace.jsx');
  assert.match(tools, /<CompareResult result=\{result\}/);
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

test('список совпадений: поиск не длиннее серверного предела, пустая страница после удаления возвращается назад, подписи для скринридера', async () => {
  const pages = await read('features/dna/DnaMatchViews.jsx');
  assert.match(pages, /type="search" className="dna-match-search" maxLength=\{100\}/);
  assert.match(pages, /data\.total > 0 && offset >= data\.total\) setOffset\(Math\.max\(0, \(pageCount\(data\.total, limit\) - 1\) \* limit\)\)/);
  assert.match(pages, /group !== 'all' && !\(data\.groups\[group\] > 0\)\) \{ setGroup\('all'\)/);
  assert.match(pages, /aria-pressed=\{!!m\.is_favorite\}/);
  assert.match(pages, /aria-label=\{t\('b-delete'\)\}/);
  assert.match(pages, /filtering \? t\('dna-nothing-found'\) : t\('dna-no-matches-text'\)/);
  assert.doesNotMatch(pages, /role="listbox"|role="option"/);
  assert.match(pages, /if \(appliedQ\.current === next\) return;/);
});

test('варианты родства по сМ: список с процентами в карточке и на странице совпадения, подпись, тексты на трёх языках', async () => {
  const pages = await read('features/dna/DnaMatchViews.jsx');
  assert.ok(pages.includes('export function CandidateList'));
  assert.ok(pages.includes('m.dna_candidates && m.is_auto && !(m.in_my_tree && m.relation_word_key)'));
  assert.ok(pages.includes('match.dna_candidates && match.is_auto && !(match.in_my_tree && match.relation_word_key)'));
  assert.ok(pages.includes('<CandidateList candidates={match.dna_candidates} withNote/>'));
  const texts = await read('features/dna/dnaTexts.js');
  for (const k of ['dna-cand-title', 'dna-cand-half', 'dna-cand-other', 'dna-cand-note']) {
    const line = texts.split('\n').find(l => l.startsWith("'" + k + "':"));
    assert.ok(line, k);
    assert.equal(line.split("','").length, 3, k + ': три языка');
  }
});
