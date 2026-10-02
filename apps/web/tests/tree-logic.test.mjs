// Тесты чистой логики виджета семейного древа.
// Запуск: node --test apps/web/tests/
//
// Проверяется ровно тот код, что лежит в index.html: функции вырезаются
// из боевого файла, а не копируются в тест.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWidget, widgetSource } from './extract.mjs';

// --- общие данные ----------------------------------------------------
// Древо Мартенсов в том виде, в каком оно есть в базе: три брата,
// у среднего четверо детей, у жены среднего свой отец.
const REL = [
  { relation_type: 'parent', from_person_id: 'peterSr', to_person_id: 'johann' },
  { relation_type: 'parent', from_person_id: 'johann', to_person_id: 'peterJr' },
  { relation_type: 'parent', from_person_id: 'johann', to_person_id: 'johannJr' },
  { relation_type: 'parent', from_person_id: 'johann', to_person_id: 'gennadi' },
  { relation_type: 'parent', from_person_id: 'alexandra', to_person_id: 'peterJr' },
  { relation_type: 'parent', from_person_id: 'alexandra', to_person_id: 'johannJr' },
  { relation_type: 'parent', from_person_id: 'alexandra', to_person_id: 'gennadi' },
  { relation_type: 'parent', from_person_id: 'gennadi', to_person_id: 'ilja' },
  { relation_type: 'parent', from_person_id: 'elena', to_person_id: 'ilja' },
  { relation_type: 'parent', from_person_id: 'yuri', to_person_id: 'elena' },
  { relation_type: 'spouse', from_person_id: 'johann', to_person_id: 'alexandra' },
  { relation_type: 'spouse', from_person_id: 'gennadi', to_person_id: 'elena' }
];

const PEOPLE = [
  { id: 'peterSr', birth_date: '14.06.1911', sex: 'male' },
  { id: 'johann', birth_date: '12.05.1939', sex: 'male' },
  { id: 'alexandra', birth_date: '25.08.1939', sex: 'female' },
  { id: 'peterJr', birth_date: '10.12.1961', sex: 'male' },
  { id: 'johannJr', birth_date: '11.02.1964', sex: 'male' },
  { id: 'gennadi', birth_date: '27.08.1966', sex: 'male' },
  { id: 'elena', birth_date: '29.01.1971', sex: 'female' },
  { id: 'yuri', birth_date: null, sex: 'male' },
  { id: 'ilja', birth_date: '04.09.1992', sex: 'male' }
];

// --- разбор и сборка дат ---------------------------------------------
test('дата: разбор точной, неполной и словесной записи', () => {
  const w = loadWidget({ functions: ['homeSplitDate', 'homeJoinDate', 'homeYearOf'] });

  assert.deepEqual(w.homeSplitDate('12.05.1939'), { day: '12', month: '5', year: '1939' });
  assert.deepEqual(w.homeSplitDate('1966-08-27'), { day: '27', month: '8', year: '1966' });
  assert.deepEqual(w.homeSplitDate('08.1966'), { day: '', month: '8', year: '1966' });
  assert.deepEqual(w.homeSplitDate('ок. 1787'), { day: '', month: '', year: '1787' });
  assert.deepEqual(w.homeSplitDate(''), { day: '', month: '', year: '' });
  assert.deepEqual(w.homeSplitDate(null), { day: '', month: '', year: '' });
});

test('дата: сборка обратно и потеря оговорки', () => {
  const w = loadWidget({ functions: ['homeSplitDate', 'homeJoinDate'] });

  assert.equal(w.homeJoinDate('27', '8', '1966'), '27.08.1966');
  assert.equal(w.homeJoinDate('', '8', '1966'), '08.1966');
  assert.equal(w.homeJoinDate('', '', '1890'), '1890');
  assert.equal(w.homeJoinDate('27', '8', ''), '');

  // Оговорка «ок.» при разборе теряется — форма обязана хранить исходную
  // строку, если поля даты не трогали. Тест фиксирует саму потерю, чтобы
  // никто не счёл её безопасной.
  const parts = w.homeSplitDate('ок. 1787');
  assert.equal(w.homeJoinDate(parts.day, parts.month, parts.year), '1787');
});

// --- геометрия связей ------------------------------------------------
test('линия: прямая вертикаль и скругления на поворотах', () => {
  const w = loadWidget({ functions: ['homeElbowPath'] });

  const straight = w.homeElbowPath(100, 50, 100, 180, 120);
  assert.match(straight, /^<path d="M100\.5 50\.5V180\.5"/);
  assert.ok(!straight.includes('Q'), 'вертикаль не должна содержать дуг');

  const elbow = w.homeElbowPath(100, 50, 260, 180, 120);
  assert.ok(elbow.includes('Q'), 'на повороте должна быть дуга');

  // Координаты садятся на полупиксель: однопиксельная линия попадает
  // в сетку экрана и не двоится.
  const snapped = w.homeElbowPath(100.4, 50.2, 260.7, 180.9, 120.3);
  assert.ok(snapped.includes('M100.5 50.5'), 'координаты должны округляться до .5');

  // На тесно стоящих карточках радиус ужимается, дуги не наезжают.
  const tight = w.homeElbowPath(100, 50, 103, 61, 55);
  assert.ok(tight.startsWith('<path'), 'тесный случай не должен ломать путь');
});

// --- раскладка по ширине ветвей --------------------------------------
test('раскладка: ветвь раздвигает соседей под своих потомков', () => {
  const w = loadWidget({ functions: ['homeComputeTreeLayout'], constants: ['HOME_CLUSTER_GAP'] });

  const rows = [
    [{ width: 438, parent: -1 }],
    [{ width: 196, parent: 0 }, { width: 196, parent: 0 }, { width: 438, parent: 0 }],
    [{ width: 196, parent: 2 }, { width: 196, parent: 2 },
     { width: 196, parent: 2 }, { width: 196, parent: 2 }]
  ];
  const res = w.homeComputeTreeLayout(rows, 46);
  const gap = (row, a, b) => res.left[row][b] - (res.left[row][a] + rows[row][a].width);

  assert.equal(gap(1, 0, 1), 46, 'братья без потомков стоят на обычном просвете');
  assert.ok(gap(1, 1, 2) > 46, 'ветвь с четырьмя детьми должна раздвинуть соседей');
  assert.equal(gap(2, 0, 1), 46);
  assert.equal(gap(2, 1, 2), 46);

  // Родитель центрируется над своими детьми.
  const parentCenter = res.left[1][2] + rows[1][2].width / 2;
  const firstChild = res.left[2][0];
  const lastChild = res.left[2][3] + rows[2][3].width;
  assert.equal(Math.round(parentCenter), Math.round((firstChild + lastChild) / 2));
});

test('раскладка: бездетная ветвь места не занимает', () => {
  const w = loadWidget({ functions: ['homeComputeTreeLayout'], constants: ['HOME_CLUSTER_GAP'] });

  const rows = [
    [{ width: 438, parent: -1 }],
    [{ width: 196, parent: 0 }, { width: 196, parent: 0 }, { width: 438, parent: 0 }]
  ];
  const res = w.homeComputeTreeLayout(rows, 46);
  assert.equal(res.left[1][1] - (res.left[1][0] + 196), 46);
  assert.equal(res.left[1][2] - (res.left[1][1] + 196), 46);
});

test('раскладка: блок без родителя на экране становится отдельным корнем', () => {
  const w = loadWidget({ functions: ['homeComputeTreeLayout'], constants: ['HOME_CLUSTER_GAP'] });

  const rows = [
    [{ width: 196, parent: -1 }],
    [{ width: 196, parent: 0 }, { width: 196, parent: -1 }]
  ];
  const res = w.homeComputeTreeLayout(rows, 46);
  assert.equal(res.left[1][0], 0);
  assert.equal(res.left[1][1], 242, 'сирота встаёт правее поддерева первого корня');
});

// --- кровная родня и пришедшие через брак -----------------------------
test('родство: жена не становится кровной через общего ребёнка', () => {
  const w = loadWidget({ functions: ['homeBloodAndMarriedIn', 'homeAncestorsOf'] });

  const kin = w.homeBloodAndMarriedIn('gennadi', REL);
  assert.ok(kin.blood.has('johann'), 'отец — кровный');
  assert.ok(kin.blood.has('alexandra'), 'мать — кровная');
  assert.ok(kin.blood.has('peterJr'), 'брат — кровный');
  assert.ok(kin.blood.has('peterSr'), 'дед — кровный');
  assert.ok(kin.blood.has('ilja'), 'сын — кровный');

  assert.ok(!kin.blood.has('elena'), 'жена не кровная, хотя мать общего ребёнка');
  assert.ok(kin.marriedIn.has('elena'), 'жена пришла через брак');
  assert.ok(!kin.blood.has('yuri'), 'тесть не кровный');

  assert.deepEqual([...w.homeAncestorsOf('elena', kin.up)], ['yuri']);
  assert.deepEqual([...w.homeAncestorsOf('alexandra', kin.up)], []);
});

test('родство: родители супруга входят в прямую линию', () => {
  const w = loadWidget({ functions: ['homeRelatedTo'] });

  const line = w.homeRelatedTo('gennadi', REL);
  assert.ok(line.has('elena'), 'супруга в прямой линии');
  assert.ok(line.has('yuri'), 'тесть — родня первой степени, а не двоюродная');
  assert.ok(line.has('peterJr'), 'брат в прямой линии');

  // Человек, привязанный только связью sibling, не выпадает из линии.
  const sib = [{ relation_type: 'sibling', from_person_id: 'a', to_person_id: 'b' }];
  const lineB = w.homeRelatedTo('a', sib);
  assert.ok(lineB.has('b'));
});

// --- семьи и порядок по старшинству ------------------------------------
test('семьи: второй родитель достраивается по браку', () => {
  const w = loadWidget({ functions: ['homeBuildFamilies'] });

  const rel = [
    { relation_type: 'parent', from_person_id: 'johann', to_person_id: 'gennadi' },
    { relation_type: 'spouse', from_person_id: 'johann', to_person_id: 'alexandra' }
  ];
  const families = w.homeBuildFamilies(
    [{ id: 'johann' }, { id: 'alexandra' }, { id: 'gennadi' }], rel);

  assert.equal(families.length, 1);
  assert.deepEqual(families[0].parents.slice().sort(), ['alexandra', 'johann']);
  assert.deepEqual(families[0].children, ['gennadi']);
});

test('семьи: брат без своих связей наследует родителей сиблинга', () => {
  const w = loadWidget({ functions: ['homeBuildFamilies'] });

  const rel = [
    { relation_type: 'parent', from_person_id: 'johann', to_person_id: 'gennadi' },
    { relation_type: 'sibling', from_person_id: 'gennadi', to_person_id: 'peterJr' }
  ];
  const families = w.homeBuildFamilies(
    [{ id: 'johann' }, { id: 'gennadi' }, { id: 'peterJr' }], rel);

  assert.equal(families.length, 1);
  assert.deepEqual(families[0].children.slice().sort(), ['gennadi', 'peterJr']);
});

// --- подсказки добавления родственника ---------------------------------
test('подсказки: брат, сестра, сын и дочь предлагаются всегда', () => {
  const w = loadWidget({
    functions: ['homeUiKindOffered', 'homeUiKindAlwaysOffered', 'homeUiKindFilledCount'],
    constants: ['HOME_REL_LIST_KEY', 'HOME_UI_KINDS']
  });

  const kinds = w.HOME_UI_KINDS;
  const offered = rel => kinds.filter(d => w.homeUiKindOffered(rel, d)).map(d => d.kind);

  const empty = { parents: [], children: [], siblings: [], spouses: [] };
  assert.ok(offered(empty).includes('father'));
  assert.ok(!offered(empty).includes('partner2'), 'второй партнёр до первого брака не предлагается');

  const filled = {
    parents: [{ person: { sex: 'male' } }],
    children: [{ person: { sex: 'male' } }],
    siblings: [{ person: { sex: 'male' } }],
    spouses: []
  };
  const list = offered(filled);
  assert.ok(!list.includes('father'), 'отец исчезает, когда уже задан');
  assert.ok(list.includes('brother'), 'брат предлагается и после первого');
  assert.ok(list.includes('son'), 'сын предлагается и после первого');

  const married = { parents: [], children: [], siblings: [], spouses: [{ person: { sex: 'female' } }] };
  const marriedList = offered(married);
  assert.ok(!marriedList.includes('spouse'), 'первый супруг исчезает после заполнения');
  assert.ok(marriedList.includes('partner2'), 'другой партнёр появляется после первого брака');
});

// --- масштаб -----------------------------------------------------------
test('масштаб: годы вместо полных дат при уменьшении', () => {
  const w = loadWidget({ functions: ['homeZoomClass'] });

  assert.ok(w.homeZoomClass(60).includes('zoom-years'));
  assert.ok(w.homeZoomClass(90).includes('zoom-years'));
  assert.ok(!w.homeZoomClass(100).includes('zoom-years'));
  assert.ok(!w.homeZoomClass(130).includes('zoom-years'));
  assert.ok(w.homeZoomClass(60).includes('zoom-far'));
  assert.ok(w.homeZoomClass(130).includes('zoom-near'));
});

// --- раскрытая линия ---------------------------------------------------
// Пилюли раскрывают линию человека: его родителей, его самого с супругом
// и его детей. Прежняя линия закрывается сама. Повторное нажатие оставляет
// только семью. Ползунок задаёт глубину относительно раскрытой линии,
// а не главного лица древа.

// Блок расчёта живёт внутри renderHomeTree и отдельной функцией не является,
// поэтому вырезается по границам комментариев и запускается с подставленным
// окружением. Это тот же код, что работает в браузере.
function loadLineFilter() {
  const source = widgetSource();
  const from = source.indexOf('  // ------------------------------------------------------------------\n  // Видимость древа');
  const to = source.indexOf('  const byGen = new Map();', from);
  assert.ok(from > 0 && to > from, 'блок расчёта видимости не найден');

  const body = source.slice(from, to);
  const factory = new Function(
    'return function (lineFor, lineMode, genLimit, relationships, people, anchorId) {' +
    '  const homeTree = { lineFor: lineFor, lineMode: lineMode };' +
    '  const homeSettings = { genLimit: genLimit };' +
    '  const anchor = anchorId ? { id: anchorId } : null;' +
    '  const spouseMap = new Map();' +
    '  relationships.forEach(function (r) {' +
    '    if (r.relation_type !== "spouse") return;' +
    '    if (!spouseMap.has(r.from_person_id)) spouseMap.set(r.from_person_id, new Set());' +
    '    if (!spouseMap.has(r.to_person_id)) spouseMap.set(r.to_person_id, new Set());' +
    '    spouseMap.get(r.from_person_id).add(r.to_person_id);' +
    '    spouseMap.get(r.to_person_id).add(r.from_person_id);' +
    '  });' +
    '  let visiblePeople = people.slice();' +
    body +
    '  return visiblePeople.map(function (p) { return p.id; });' +
    '};');
  return factory();
}

// Три поколения: дед, отец с матерью, трое сыновей, у среднего жена,
// её отец и сестра, и двое внуков.
const LINE_REL = [
  { relation_type: 'parent', from_person_id: 'ded', to_person_id: 'otec' },
  { relation_type: 'parent', from_person_id: 'otec', to_person_id: 'ya' },
  { relation_type: 'parent', from_person_id: 'otec', to_person_id: 'brat' },
  { relation_type: 'parent', from_person_id: 'mat', to_person_id: 'ya' },
  { relation_type: 'parent', from_person_id: 'mat', to_person_id: 'brat' },
  { relation_type: 'parent', from_person_id: 'ya', to_person_id: 'syn' },
  { relation_type: 'parent', from_person_id: 'zhena', to_person_id: 'syn' },
  { relation_type: 'parent', from_person_id: 'syn', to_person_id: 'vnuk' },
  { relation_type: 'parent', from_person_id: 'test', to_person_id: 'zhena' },
  { relation_type: 'parent', from_person_id: 'test', to_person_id: 'svoyachenica' },
  { relation_type: 'spouse', from_person_id: 'ya', to_person_id: 'zhena' },
  { relation_type: 'spouse', from_person_id: 'otec', to_person_id: 'mat' }
];
const LINE_PEOPLE = ['ded', 'otec', 'mat', 'ya', 'brat', 'zhena', 'test',
  'svoyachenica', 'syn', 'vnuk'].map(id => ({ id }));

test('линия: положение 1 показывает родителей, себя и детей', () => {
  const filter = loadLineFilter();
  const visible = new Set(filter('ya', 'line', 1, LINE_REL, LINE_PEOPLE, 'ya'));

  assert.ok(visible.has('otec'), 'отец виден');
  assert.ok(visible.has('mat'), 'мать видна');
  assert.ok(visible.has('ya'));
  assert.ok(visible.has('zhena'), 'супруга видна');
  assert.ok(visible.has('syn'), 'сын виден');
  assert.ok(visible.has('brat'), 'родной брат входит в линию');

  assert.ok(!visible.has('ded'), 'дед — второе колено, при положении 1 скрыт');
  assert.ok(!visible.has('vnuk'), 'внук — второе колено вниз, скрыт');
  assert.ok(!visible.has('test'), 'родня жены не входит в линию мужа');
});

test('линия: каждое деление ползунка добавляет по уровню в обе стороны', () => {
  const filter = loadLineFilter();
  const second = new Set(filter('ya', 'line', 2, LINE_REL, LINE_PEOPLE, 'ya'));

  assert.ok(second.has('ded'), 'дед появился на втором делении');
  assert.ok(second.has('vnuk'), 'внук появился на втором делении');
});

test('линия: положение 5+ снимает ограничение', () => {
  const filter = loadLineFilter();
  const all = new Set(filter('ya', 'line', 5, LINE_REL, LINE_PEOPLE, 'ya'));

  assert.ok(all.has('ded'));
  assert.ok(all.has('vnuk'));
});

test('линия: раскрытие линии отца убирает внуков', () => {
  const filter = loadLineFilter();
  const visible = new Set(filter('otec', 'line', 1, LINE_REL, LINE_PEOPLE, 'ya'));

  assert.ok(visible.has('ded'), 'дед — родитель отца');
  assert.ok(visible.has('otec'));
  assert.ok(visible.has('mat'), 'жена отца');
  assert.ok(visible.has('ya'), 'сын отца');
  assert.ok(visible.has('brat'), 'второй сын отца');

  assert.ok(!visible.has('syn'), 'внук отца уходит: это следующее колено');
  assert.ok(!visible.has('vnuk'));
});

test('линия: раскрытие линии жены показывает её родню и убирает родню мужа', () => {
  const filter = loadLineFilter();
  const visible = new Set(filter('zhena', 'line', 1, LINE_REL, LINE_PEOPLE, 'ya'));

  assert.ok(visible.has('test'), 'отец жены появился');
  assert.ok(visible.has('svoyachenica'), 'сестра жены появилась');
  assert.ok(visible.has('zhena'));
  assert.ok(visible.has('ya'), 'муж остаётся как супруг');
  assert.ok(visible.has('syn'), 'общий сын остаётся');

  assert.ok(!visible.has('otec'), 'родители мужа скрыты');
  assert.ok(!visible.has('brat'), 'брат мужа скрыт: он не входит в линию жены');
});

test('линия: повторное нажатие оставляет только семью', () => {
  const filter = loadLineFilter();
  const visible = new Set(filter('ya', 'family', 3, LINE_REL, LINE_PEOPLE, 'ya'));

  assert.ok(visible.has('ya'));
  assert.ok(visible.has('zhena'), 'супруга остаётся');
  assert.ok(visible.has('syn'), 'дети остаются');

  assert.ok(!visible.has('otec'), 'родители уходят в режиме одной семьи');
  assert.ok(!visible.has('brat'), 'братья тоже уходят: остаётся только своя семья');
  assert.ok(!visible.has('vnuk'), 'внуки тоже не показываются');
});

test('карточка не содержит корзину удаления', () => {
  const source = widgetSource();
  assert.ok(!source.includes("data-role=\"del\""),
    'удаление персоны доступно только из формы редактирования');
});

// --- защита от регрессий в разметке ------------------------------------
test('карточка при сильном уменьшении не остаётся пустой', async () => {
  const { widgetSource } = await import('./extract.mjs');
  const css = widgetSource();

  // Правило, которое пряталo всё содержимое карточки, возвращаться не должно.
  assert.ok(!css.includes('.ht-canvas.zoom-far .ht-person > *'),
    'скрытие всего содержимого карточки при уменьшении удалено намеренно');
});

// ── Живой человек, скрытый от участника дерева (задача 2б, 02.10) ─────────
// Сервер отдаёт участнику у живого только фамилию, девичью фамилию и пометку
// privacyMasked. Виджет показывает «<метка> Фамилия (девичья)», как у Ancestry
// (образец владельца), а не «Без имени». В тестах t(key) возвращает сам ключ.
test('скрытый живой в виджете: метка вместо имени, фамилия и девичья остаются', () => {
  const w = loadWidget({ functions: ['homePersonName', 'homeNameLines'] });
  const masked = { privacyMasked: true, given_name: null, surname: 'Fott', maiden_name: 'Voth' };
  assert.equal(w.homePersonName(masked), 'ht-private Fott (Voth)');
  assert.equal(w.homePersonName({ privacyMasked: true, surname: 'Kinast' }), 'ht-private Kinast');
  assert.equal(
    w.homeNameLines(masked, 'нет'),
    '<span class="ht-name">ht-private</span><span class="ht-name">Fott</span><span class="ht-name">(Voth)</span>'
  );
  // Открытый человек — как раньше.
  assert.equal(w.homePersonName({ given_name: 'Johann', surname: 'Martens' }), 'Johann Martens');
});
