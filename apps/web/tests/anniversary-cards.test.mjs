import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dateBadge, groupByMonth, kindText, monthLabel, ordinalEn, thumbnailUrl
} from '../src/features/anniversaries/anniversaryText.js';

const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const UUID_A = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const UUID_B = '9b2f1c7a-1d6e-4e0f-8a55-6b7c9d0e1f23';

test('порядковые числительные EN: 1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 101st 111th', () => {
  const cases = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 11: '11th', 12: '12th', 13: '13th', 21: '21st', 22: '22nd', 23: '23rd', 101: '101st', 111: '111th', 112: '112th', 120: '120th' };
  for (const [n, expected] of Object.entries(cases)) assert.equal(ordinalEn(Number(n)), expected, String(n));
});

test('подпись: число лет и вид события на русском, немецком и английском', () => {
  assert.equal(kindText('ru', 'birthday', 45), '45-й день рождения');
  assert.equal(kindText('ru', 'anniversary', 18), '18-я годовщина свадьбы');
  assert.equal(kindText('ru', 'death', 20), '20-я годовщина смерти');
  assert.equal(kindText('de', 'birthday', 45), '45. Geburtstag');
  assert.equal(kindText('de', 'anniversary', 18), '18. Hochzeitstag');
  assert.equal(kindText('de', 'death', 20), '20. Todestag');
  assert.equal(kindText('en', 'birthday', 1), '1st birthday');
  assert.equal(kindText('en', 'anniversary', 22), '22nd wedding anniversary');
  assert.equal(kindText('en', 'death', 11), '11th death anniversary');
  assert.equal(kindText('xx', 'birthday', 5), '5. Geburtstag', 'неизвестный язык — немецкий, язык по умолчанию проекта');
});

test('плашка и заголовок месяца: день недели, число и месяц по ближайшей дате в UTC на трёх языках', () => {
  assert.deepEqual(dateBadge('en', '2027-01-29'), { weekday: 'Fri', day: 29, month: 'Jan' });
  assert.equal(dateBadge('de', '2027-01-29').weekday, 'Fr');
  assert.match(dateBadge('ru', '2027-01-29').weekday, /^пт/i);
  assert.match(dateBadge('ru', '2027-01-29').month, /^янв/);
  assert.equal(monthLabel('en', '2026-11-30'), 'November 2026');
  assert.equal(monthLabel('de', '2026-12-06'), 'Dezember 2026');
  assert.equal(monthLabel('ru', '2026-12-06'), 'Декабрь 2026');
});

test('группы по месяцам идут по порядку списка, переход через Новый год даёт январь 2027, пустых месяцев нет', () => {
  const items = [
    { type: 'death', personId: 'a', nextDate: '2026-11-30' },
    { type: 'birthday', personId: 'b', nextDate: '2026-11-30' },
    { type: 'birthday', personId: 'c', nextDate: '2026-12-10' },
    { type: 'death', personId: 'd', nextDate: '2027-01-29' }
  ];
  const groups = groupByMonth(items, 'ru');
  assert.deepEqual(groups.map(g => g.label), ['Ноябрь 2026', 'Декабрь 2026', 'Январь 2027']);
  assert.deepEqual(groups.map(g => g.items.length), [2, 1, 1]);
  assert.deepEqual(groupByMonth([], 'ru'), []);
});

test('адрес миниатюры строится только из двух настоящих UUID', () => {
  assert.equal(thumbnailUrl(UUID_A, UUID_B), `/api/trees/${UUID_A}/documents/${UUID_B}/thumbnail`);
  assert.equal(thumbnailUrl(UUID_A, null), null);
  assert.equal(thumbnailUrl(UUID_A, '../../etc/passwd'), null);
  assert.equal(thumbnailUrl('x/y', UUID_B), null);
});

test('компонент: ключ карточки тип+id, ленивые картинки, свои классы ann-card, общие классы не используются', () => {
  const view = read('../src/features/anniversaries/AnniversariesView.jsx');
  assert.match(view, /loading="lazy"/);
  assert.match(view, /decoding="async"/);
  assert.match(view, /width=\{45\} height=\{45\}/);
  assert.match(view, /thumbnailUrl\(/);
  assert.doesNotMatch(view, /member-row|members-list|ann-when/);
  assert.doesNotMatch(view, /key=\{i\}/);
  // Два месяца (слово владельца 08.11.2026): текущий целиком и следующий; без обрезки списка.
  assert.match(view, /anniversaries\?months=2/);
  assert.doesNotMatch(view, /days=90/);
});

// CSS без комментариев; блоки @media вырезаны отдельно (на телефоне единица равна 1 px).
const cssFull = () => read('../src/features/anniversaries/anniversaries.css').replace(/\/\*[\s\S]*?\*\//g, '');
const MEDIA = /@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^{}]*\}/g;

test('стили: размеры карточки заданы единицей --ann-u, окно фото 45, значок 18, ряд 51, высота 72, колонка 838', () => {
  const css = cssFull();
  assert.match(css, /--ann-row:\s*calc\(51 \* var\(--ann-u\)\)/);
  assert.match(css, /--ann-photo:\s*calc\(45 \* var\(--ann-u\)\)/);
  assert.match(css, /--ann-icon:\s*calc\(18 \* var\(--ann-u\)\)/);
  // Размер карточки 838×72 по слову владельца 08.11.2026 (замер на его скриншоте: x 307→1145, y 422→494).
  assert.match(css, /height:\s*calc\(72 \* var\(--ann-u\)\)/);
  assert.match(css, /max-width:\s*calc\(838 \* var\(--ann-u\)\)/);
  // Блок фото фиксированной ширины: колонка текста стоит на одном месте у одиночных и парных карточек
  // (по слову владельца 08.11.2026 «как на скриншоте»: текст начинается в 210 px от левого края ряда).
  assert.match(css, /\.ann-media\s*\{[^}]*width:\s*calc\(122 \* var\(--ann-u\)\)[^}]*justify-content:\s*flex-start/);
  assert.match(css, /\.ann-text\s*\{[^}]*margin-left:\s*calc\(15 \* var\(--ann-u\)\)/);
  // Текст одним абзацем: одна строка, а если не помещается — две, не больше трёх (3 × 17 = 51 = ряд).
  assert.match(css, /line-clamp:\s*3/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /\.ann-p\s*\{[^}]*text-align:\s*center/);
  assert.match(css, /\.ann-p\s*\{[^}]*font-size:\s*calc\(13 \* var\(--ann-u\)\)[^}]*line-height:\s*calc\(17 \* var\(--ann-u\)\)/);
  // Плашка даты того же размера, что окно фото.
  assert.match(css, /\.ann-date\s*\{[^}]*width:\s*var\(--ann-photo\)[^}]*height:\s*var\(--ann-photo\)/);
  // Общие .panel и .panel h3 из styles.css подключаются позже: правила экрана должны быть сильнее.
  assert.match(css, /\.panel\.ann-panel\s*\{\s*padding:\s*0/);
  assert.match(css, /\.ann-panel \.ann-month-title/);
  // Колонка карточек по центру страницы.
  assert.match(css, /\.ann-month\s*\{[^}]*margin:\s*0 auto/);
  // Срока «через N дней» и подсветки сегодняшнего дня в карточке нет: дата стоит на плашке.
  assert.doesNotMatch(css, /\.today/);
  const view = read('../src/features/anniversaries/AnniversariesView.jsx');
  assert.doesNotMatch(view, /inDays|today/);
  assert.match(view, /className="ann-p"/);
  assert.doesNotMatch(view, /ann-line/);
});

test('масштаб: единица --ann-u не больше 1 px и уменьшается вместе с окном; container-type и cqw нет', () => {
  const css = cssFull();
  // container-type у панели обнулял её ширину по содержимому, и страница сжималась до ширины заголовка
  // (на экране владельца карточка выходила 446 px вместо 838): ни container-type, ни cqw, ни @supports.
  assert.doesNotMatch(css, /container-type|cqw|@supports/);
  // Единица: 1 px при окне от 958 px, ниже — пропорционально (запас 120 px: поля страницы и полоса прокрутки), не меньше 0,95 px.
  assert.match(css, /--ann-u:\s*min\(1px,\s*max\(0\.95px,\s*calc\(\(100vw - 120px\) \/ 838\)\)\)/);
  // Фиксированная ширина только с окна 917 px: ниже карточка занимает колонку (иначе страница раздувается).
  assert.match(css, /@media \(min-width:\s*917px\)\s*\{\s*\.ann-month\s*\{[^}]*width:\s*calc\(838 \* var\(--ann-u\)\)[^}]*max-width:\s*100%/);
  // До 720 px (телефон) единица равна 1 px; блок идёт после объявления единицы.
  assert.match(css, /@media \(max-width:\s*720px\)\s*\{\s*\.ann-month\s*\{\s*--ann-u:\s*1px/);
  assert.ok(css.indexOf('@media (max-width: 720px)') > css.indexOf('--ann-u: min('), 'правило телефона должно стоять после объявления единицы');
  // Сжатие отступов на узком экране сохранено.
  assert.match(css, /@media \(max-width:\s*480px\)/);
  // На телефоне блок фото по ширине содержимого (пара внахлёст), а не фиксированные 122.
  assert.match(css, /@media \(max-width:\s*480px\)[\s\S]*\.ann-media\s*\{[^}]*width:\s*auto/);
});

test('масштаб: вне блоков @media и определений --ann-u в стилях экрана нет «голых» пикселей', () => {
  const css = cssFull().replace(MEDIA, '').replace(/--ann-u:[^;]*;/g, '');
  const bare = css.match(/(?<![\w.])\d*\.?\d+px/g);
  assert.equal(bare, null, 'найдены размеры в px: ' + (bare || []).join(', '));
  assert.doesNotMatch(css, /\d\s*rem\b/, 'rem не масштабируется единицей');
});

test('блок на главной: подпись смерти не «свадьба», ключ ann-death есть во всех трёх словарях, срез 50', () => {
  const dash = read('../src/features/cabinet/UserDashboard.jsx');
  assert.match(dash, /death:\s*'ann-death'/);
  assert.doesNotMatch(dash, /a\.type === 'birthday' \? 'ann-birthday' : 'ann-wedding'/);
  const text = read('../src/i18n.jsx');
  assert.equal(text.split("'ann-death'").length - 1, 3);
  assert.match(dash, /slice\(0, DATES_LIMIT\)/);
});
