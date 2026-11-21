// Раздел «История вероисповеданий» (apps/web/src/features/faith-history).
// Тексты проверяются как данные: одинаковая форма на трёх языках, число блоков,
// отсутствие мест, снятых владельцем 09.11.2026 (названия сёл, детали католических
// поселений, названия архивов, метки «не сверено»). Компонент проверяется по исходнику.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { FAITH_TEXTS } from '../src/features/faith-history/faithTexts.js';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const LANGS = ['ru', 'de', 'en'];

// Форма текста: число вкладок, блоков, абзацев, пунктов, наличие подписей.
function shape(texts) {
  return texts.tabs.map(tab => ({
    id: tab.id,
    blocks: tab.blocks.map(block => ({
      paragraphs: (block.paragraphs || []).length,
      items: (block.items || []).map(item => Boolean(item.label)),
      ordered: Boolean(block.ordered)
    }))
  }));
}

test('три языка, три вкладки, одинаковые идентификаторы вкладок', () => {
  assert.deepEqual(Object.keys(FAITH_TEXTS).sort(), [...LANGS].sort());
  for (const lang of LANGS) {
    assert.deepEqual(FAITH_TEXTS[lang].tabs.map(tab => tab.id), ['germans', 'orthodoxy', 'greeks'], lang);
  }
});

test('форма текстов RU, DE и EN совпадает: блоки, абзацы, пункты, подписи пунктов', () => {
  const reference = shape(FAITH_TEXTS.ru);
  for (const lang of ['de', 'en']) assert.deepEqual(shape(FAITH_TEXTS[lang]), reference, lang);
});

test('число пунктов и блоков по вкладкам: 18/17/9 пунктов, 7/3/5 блоков, 2 пункта литературы', () => {
  for (const lang of LANGS) {
    const tabs = FAITH_TEXTS[lang].tabs;
    assert.deepEqual(tabs.map(tab => tab.blocks.reduce((sum, block) => sum + (block.items || []).length, 0)), [18, 17, 9], lang);
    assert.deepEqual(tabs.map(tab => tab.blocks.length), [7, 3, 5], lang);
    assert.equal(FAITH_TEXTS[lang].literature.length, 2, lang);
  }
});

test('все строки непустые и без разметки Markdown', () => {
  const strings = [];
  const walk = value => {
    if (typeof value === 'string') strings.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(FAITH_TEXTS);
  assert.ok(strings.length > 300);
  for (const text of strings) {
    assert.ok(text.trim().length > 0, 'пустая строка');
    assert.doesNotMatch(text, /\*\*|\]\(|^#{1,6} /, text);
  }
});

test('в текстах нет мест, снятых владельцем 09.11.2026', () => {
  const forbidden = [
    'Где искать', 'Wo suchen', 'Where to look', 'Черновик', 'Сверено', 'Не сверено', 'Geprüft am',
    'Noch nicht Zeile', 'Checked on', 'Not yet checked',
    'Историческая литература', 'Historische Literatur', 'Historical literature',
    'Материалы государственных архивов', 'Materialien der Staatsarchive', 'State archive materials',
    'Mennonite Heritage Archives', 'Bethel', 'Winnipeg', 'Виннипег', 'Энгельс', 'Engels',
    'FamilySearch', 'ФамилиСёрч', 'Rostow', 'Rostov', 'Краснодар', 'Krasnodar', 'Georgien', 'Грузия',
    'Donezk', 'Донецк', 'Donetsk', 'Мариупольский уезд', 'Kreis Mariupol', 'Mariupol district',
    'двух десятков', 'zwei Dutzend', 'two dozen',
    'подсказывает конфесс', 'Ein Dorf, ein Glaube', 'Одна деревня', 'Ortsname die Konfession',
    'One village, one faith', 'village name often hints',
    'почти всегда однородн', 'meist konfessionell einheitlich', 'usually of one confession',
    'Тираспол', 'Tiraspol', 'Могилёв', 'Mohilew', 'Mohilev', 'Saratow', 'Saratov', 'правом берегу',
    'rechten Wolgaufer', 'right bank of the Volga',
    'Урзуф', 'Ursuf', 'Urzuf', 'Ялта', 'Jalta', 'Yalta', 'Сартана', 'Sartana',
    'Старый Крым', 'Starij Krym', 'Stary Krym',
    '1819', '1847', 'Archive in Kanada', 'archives in Canada', 'архивы общин в Канаде'
  ];
  const all = JSON.stringify(FAITH_TEXTS).toLowerCase();
  for (const text of forbidden) assert.ok(!all.includes(text.toLowerCase()), text);
});

test('даты, подтверждённые справочниками, на месте во всех языках', () => {
  for (const lang of LANGS) {
    const all = JSON.stringify(FAITH_TEXTS[lang]);
    for (const year of ['1763', '1764', '1804', '1789', '1860', '1867', '1944', '1589', '1721', '1722', '1802', '1837', '1778', '1814', '1949']) {
      assert.ok(all.includes(year), lang + ' ' + year);
    }
  }
});

test('меню: пункт faith-history последний в группе «Главное», подписи на трёх языках', () => {
  const context = { window: {} };
  vm.runInNewContext(read('../menu.js'), context);
  const main = Array.from(context.window.GAMLB_MENU).find(group => group.id === 'main');
  const ids = Array.from(main.items, item => item.id);
  assert.equal(ids[ids.length - 1], 'faith-history');
  assert.equal(ids.filter(id => id === 'faith-history').length, 1);
  const item = main.items.find(entry => entry.id === 'faith-history');
  assert.equal(item.labels.ru, 'История вероисповеданий');
  assert.equal(item.labels.de, 'Glaubensgeschichte');
  assert.equal(item.labels.en, 'History of Faiths');
});

test('main.jsx выводит раздел по идентификатору faith-history', () => {
  const main = read('../src/main.jsx');
  assert.match(main, /import FaithHistoryView from "\.\/features\/faith-history\/FaithHistoryView\.jsx";/);
  assert.match(main, /\{active === 'faith-history' && <FaithHistoryView\/>\}/);
});

test('компонент: вкладки по WAI-ARIA, без адреса, без запросов, без innerHTML', () => {
  const source = read('../src/features/faith-history/FaithHistoryView.jsx');
  for (const part of ['role="tablist"', 'role="tab"', 'role="tabpanel"', 'aria-selected', 'aria-controls', 'aria-labelledby',
    "'ArrowRight'", "'ArrowLeft'", "'Home'", "'End'"]) {
    assert.ok(source.includes(part), part);
  }
  assert.match(source, /tabIndex=\{index === selected \? 0 : -1\}/);
  assert.doesNotMatch(source, /URLSearchParams|pushState|replaceState|location\.|tab=/);
  assert.doesNotMatch(source, /apiFetch|fetch\(|dangerouslySetInnerHTML|localStorage/);
});

test('стили: свой префикс faith-, обычный вес шрифта, без правил для чужих классов', () => {
  const css = read('../src/features/faith-history/faith-history.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = css.match(/[^{}]+(?=\{)/g).join(',');
  for (const selector of selectors.split(',').map(s => s.trim()).filter(s => s && !s.startsWith('@'))) {
    assert.match(selector, /\.faith-/, selector);
  }
  assert.doesNotMatch(css, /font-weight:\s*(500|600|700|800|bold)/);
  assert.doesNotMatch(css, /\.hist-|\.dna-tab/);
});
