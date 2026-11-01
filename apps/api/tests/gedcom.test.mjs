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
import { loadGedcomData } from '../src/gedcomData.js';

const genealogySource = await fs.readFile(fileURLToPath(new URL('../src/genealogy.js', import.meta.url)), 'utf8');
const backupSource = await fs.readFile(fileURLToPath(new URL('../src/backup.js', import.meta.url)), 'utf8');

// F09: бэкап передавал в exportGedcom связи вместо семей — в tree.ged не было FAM.
test('backup.js собирает GEDCOM из люди+семьи (loadGedcomData), а не из relationships', () => {
  assert.ok(/exportGedcom\(await loadGedcomData\(/.test(backupSource));
  assert.ok(!/exportGedcom\(\{[^)]*relationships/.test(backupSource));
});

test('loadGedcomData отдаёт семьи, и tree.ged содержит блоки FAM', async () => {
  const db = {
    query: async (sql) => (/from families f/.test(sql)
      ? { rows: [{ id: 'f1', partners: ['p1', 'p2'], children: ['p3'], marriage_date: '1935', marriage_place: null }] }
      : { rows: [
          { id: 'p1', sex: 'M', given_name: 'Пётр', surname: 'Тестов' },
          { id: 'p2', sex: 'F', given_name: 'Анна', surname: 'Тестова' },
          { id: 'p3', sex: 'M', given_name: 'Иван', surname: 'Тестов' }
        ] })
  };
  const data = await loadGedcomData(db, 'tree-1');
  assert.equal(data.families.length, 1);
  const lines = exportGedcom(data).split('\r\n');
  assert.ok(lines.includes('0 @f1@ FAM'));
  assert.ok(lines.includes('1 CHIL @p3@'));
});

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

// ── Пакет 5 (решение владельца 09.10.2026): пол и события из файла MyHeritage ──
//
// Строки — из выгрузки MyHeritage владельца (давно умершие люди, служебные
// строки _UID/_UPD/RIN убраны); у Cornelius события RESI и EVEN добавлены для
// проверки — в файле их у него нет. Прежний разбор не читал SEX, а DATE и PLAC
// любого события приписывал последнему из BIRT/DEAT/MARR: захоронение затирало
// место смерти. В файле владельца таких людей 251.

const SUSANNA = [
  '0 @I500055@ INDI', '1 NAME Susanna J. /Martens/', '2 GIVN Susanna J.', '2 SURN Martens', '2 NSFX #1036105 ♀',
  '1 SEX F',
  '1 BIRT', '2 DATE 17 MAR 1861', '2 PLAC Wernersdorf, Molotschna, South Russia',
  '1 DEAT Y', '2 DATE 9 DEC 1948', '2 PLAC Vancouver, British Columbia, Canada', '2 AGE 87',
  '1 BURI', '2 PLAC Yarrow, British Columbia'
];
const CORNELIUS = [
  '0 @I500065@ INDI', '1 NAME Cornelius /Martens/', '1 SEX M',
  '1 BIRT', '2 DATE 1764',
  '1 RESI', '2 PLAC Markushof, Klein Werder, Prussia',
  '1 DEAT', '2 DATE ABT 1819', '2 PLAC Markushof, Klein Werder, Prussia',
  '1 EVEN', '2 TYPE Erwähnung', '2 DATE 1776', '2 PLAC Elbing'
];
const wrap = (...records) => ['0 HEAD', ...records.flat(), '0 TRLR'].join('\r\n');
const eventOf = (person, type) => person.events.find((event) => event.type === type);

test('parseGedcom: пол из SEX — M мужчина, F женщина, без SEX — не указан', () => {
  const parsed = parseGedcom(wrap(SUSANNA, CORNELIUS, ['0 @I9@ INDI', '1 NAME Без /Пола/']));
  assert.equal(parsed.people[0].sex, 'female');
  assert.equal(parsed.people[1].sex, 'male');
  assert.equal(parsed.people[2].sex, null);
});

test('parseGedcom: захоронение не затирает смерть (Susanna J. Martens: Vancouver, а не Yarrow)', () => {
  const [susanna] = parseGedcom(wrap(SUSANNA)).people;
  assert.deepEqual(eventOf(susanna, 'death'), { type: 'death', date: '9 DEC 1948', place: 'Vancouver, British Columbia, Canada' });
  assert.deepEqual(eventOf(susanna, 'birth'), { type: 'birth', date: '17 MAR 1861', place: 'Wernersdorf, Molotschna, South Russia' });
});

test('parseGedcom: место жительства и другие события не затирают рождение и смерть (Cornelius 1764)', () => {
  const [cornelius] = parseGedcom(wrap(CORNELIUS)).people;
  assert.deepEqual(eventOf(cornelius, 'birth'), { type: 'birth', date: '1764', place: null });
  assert.deepEqual(eventOf(cornelius, 'death'), { type: 'death', date: 'ABT 1819', place: 'Markushof, Klein Werder, Prussia' });
});

test('exportGedcom: пишет пол и смерть', () => {
  const text = exportGedcom({
    people: [{ id: 'p1', given_name: 'Susanna J.', surname: 'Martens', sex: 'female', birth_date: '17 MAR 1861', birth_place: null, death_date: '9 DEC 1948', death_place: 'Vancouver, British Columbia, Canada' }],
    families: []
  });
  const lines = text.split('\r\n');
  assert.ok(lines.includes('1 SEX F'), 'нет пола');
  const at = lines.indexOf('1 DEAT');
  assert.ok(at > 0, 'нет смерти');
  assert.equal(lines[at + 1], '2 DATE 9 DEC 1948');
  assert.equal(lines[at + 2], '2 PLAC Vancouver, British Columbia, Canada');
});

test('genealogy.js: импорт записывает пол, выгрузка читает пол и смерть', async () => {
  const importBody = genealogySource.slice(genealogySource.indexOf("router.post('/trees/:treeId/import/gedcom'"), genealogySource.indexOf("router.get('/trees/:treeId/export/gedcom'"));
  assert.match(importBody, /insert into persons\(tree_id, ?sex\)/, 'импорт не пишет пол');
  // Запрос людей для выгрузки вынесен в gedcomData.js (общий с бэкапом, F09).
  const exportBody = await fs.readFile(fileURLToPath(new URL('../src/gedcomData.js', import.meta.url)), 'utf8');
  assert.match(exportBody, /p\.sex/, 'выгрузка не читает пол');
  assert.match(exportBody, /as death_date/, 'выгрузка не читает дату смерти');
  assert.match(exportBody, /as death_place/, 'выгрузка не читает место смерти');
});

// Выгрузка «Древа Жизни» 6 повторяет одно и то же событие рождения или смерти
// до 8 раз подряд (одинаковые дата и место); разбор склеивает такие повторы,
// чтобы импорт не писал в дерево десятки одинаковых событий.
const repeat = (n, ...lines) => Array.from({ length: n }, () => lines).flat();
const eventsOf = (person, type) => person.events.filter((event) => event.type === type);

test('parseGedcom: одинаковые события рождения склеиваются в одно (восемь повторов)', () => {
  const [p] = parseGedcom(wrap(['0 @I1@ INDI', '1 NAME Anna /Muster/', '1 SEX M',
    ...repeat(8, '1 BIRT', '2 DATE 24 DEC 1846', '2 PLAC Russland, Volhynien, Karolswalde')])).people;
  assert.deepEqual(eventsOf(p, 'birth'), [{ type: 'birth', date: '24 DEC 1846', place: 'Russland, Volhynien, Karolswalde' }]);
});

test('parseGedcom: регистр и лишние пробелы в дате и месте не мешают склейке, остаётся первое написание', () => {
  const [p] = parseGedcom(wrap(['0 @I1@ INDI', '1 NAME A /B/',
    '1 DEAT', '2 DATE 30 MAR 1906', '2 PLAC Pawnee Rock, Kansas',
    '1 DEAT', '2 DATE 30  mar 1906 ', '2 PLAC pawnee  rock,  kansas'])).people;
  assert.deepEqual(eventsOf(p, 'death'), [{ type: 'death', date: '30 MAR 1906', place: 'Pawnee Rock, Kansas' }]);
});

test('parseGedcom: разные даты одного типа остаются обе, порядок сохраняется', () => {
  const [p] = parseGedcom(wrap(['0 @I1@ INDI', '1 NAME A /B/',
    '1 BIRT', '2 DATE 1846', '1 BIRT', '2 DATE 1847', '1 BIRT', '2 DATE 1846'])).people;
  assert.deepEqual(eventsOf(p, 'birth').map((e) => e.date), ['1846', '1847']);
});

test('parseGedcom: одна дата, разные места — остаются оба события, повторы каждого склеены', () => {
  const [p] = parseGedcom(wrap(['0 @I1@ INDI', '1 NAME A /B/',
    ...repeat(3, '1 DEAT', '2 DATE 30 MAR 1906', '2 PLAC Ks., Barton Co., Pawnee Rock'),
    ...repeat(3, '1 DEAT', '2 DATE 30 MAR 1906', '2 PLAC USA, Kansas, Pawnee Rock')])).people;
  assert.deepEqual(eventsOf(p, 'death').map((e) => e.place), ['Ks., Barton Co., Pawnee Rock', 'USA, Kansas, Pawnee Rock']);
});

test('parseGedcom: чередование двух вариантов места не плодит события', () => {
  const lines = [];
  for (let i = 0; i < 4; i++) {
    lines.push('1 DEAT', '2 DATE 1906', '2 PLAC Ks., Pawnee Rock', '1 DEAT', '2 DATE 1906', '2 PLAC USA, Pawnee Rock');
  }
  const [p] = parseGedcom(wrap(['0 @I1@ INDI', '1 NAME A /B/', ...lines])).people;
  assert.equal(eventsOf(p, 'death').length, 2);
});

test('parseGedcom: «DEAT Y» без даты и места, повторённый, остаётся одним событием', () => {
  const [p] = parseGedcom(wrap(['0 @I1@ INDI', '1 NAME A /B/', '1 DEAT Y', '1 DEAT Y', '1 DEAT Y'])).people;
  assert.deepEqual(eventsOf(p, 'death'), [{ type: 'death', date: null, place: null }]);
});

test('parseGedcom: рождение и смерть с одинаковыми датой и местом — разные события', () => {
  const [p] = parseGedcom(wrap(['0 @I1@ INDI', '1 NAME A /B/',
    '1 BIRT', '2 DATE 1900', '2 PLAC X', '1 DEAT', '2 DATE 1900', '2 PLAC X'])).people;
  assert.deepEqual(p.events.map((e) => e.type), ['birth', 'death']);
});

test('parseGedcom: повторные браки семьи склеиваются, события разных людей не смешиваются', () => {
  const parsed = parseGedcom(wrap(
    ['0 @I1@ INDI', '1 NAME A /B/', ...repeat(2, '1 BIRT', '2 DATE 1900')],
    ['0 @I2@ INDI', '1 NAME C /D/', ...repeat(2, '1 BIRT', '2 DATE 1900')],
    ['0 @F1@ FAM', '1 HUSB @I1@', '1 WIFE @I2@', ...repeat(3, '1 MARR', '2 DATE 1925', '2 PLAC Y')]
  ));
  assert.equal(eventsOf(parsed.people[0], 'birth').length, 1);
  assert.equal(eventsOf(parsed.people[1], 'birth').length, 1);
  assert.deepEqual(parsed.families[0].events, [{ type: 'marriage', date: '1925', place: 'Y' }]);
});
