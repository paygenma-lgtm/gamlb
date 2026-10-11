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

// ── Этап Б (03.10): дата по частям, точность, отчество, девичья, захоронение ──

const { parseDateParts, composeDate } = await import('../src/features/edit-person/model/dateParts.ts');

test('дата разбирается на день, месяц, год; непонятная остаётся как есть', () => {
  assert.deepEqual(parseDateParts('12.05.1939'), { day: '12', month: '05', year: '1939' });
  assert.deepEqual(parseDateParts('05.1939'), { day: '', month: '05', year: '1939' });
  assert.deepEqual(parseDateParts('1939'), { day: '', month: '', year: '1939' });
  assert.deepEqual(parseDateParts('25 AUG 1939'), { day: '25', month: '08', year: '1939' }, 'дата из GEDCOM');
  assert.deepEqual(parseDateParts(''), { day: '', month: '', year: '' });
  assert.equal(parseDateParts('ок. 1912'), null, 'неразборчивая запись не угадывается');
});

test('дата собирается обратно в тот же вид, что хранится в базе', () => {
  assert.equal(composeDate({ day: '12', month: '05', year: '1939' }), '12.05.1939');
  assert.equal(composeDate({ day: '', month: '05', year: '1939' }), '05.1939');
  assert.equal(composeDate({ day: '', month: '', year: '1939' }), '1939');
  assert.equal(composeDate({ day: '', month: '', year: '' }), '');
  assert.equal(composeDate({ day: '7', month: '3', year: '1901' }), '07.03.1901');
});

test('в форме: отчество, девичья фамилия, точность дат, место захоронения', () => {
  for (const text of ['Отчество', 'Девичья фамилия', 'Место захоронения', 'Точно', 'Около', 'До', 'После']) {
    assert.ok(modal.includes(text), `в форме нет «${text}»`);
  }
  for (const field of ['patronymic', 'maidenName', 'birthDatePrecision', 'deathDatePrecision', 'burialPlace']) {
    assert.ok(modal.includes(`register('${field}')`), `поле ${field} не в форме`);
  }
});

test('подпись «Место захоронения» — без «или кладбище»', () => {
  // Замечание владельца 10.10: «Место захоронения или кладбище» укоротить.
  assert.match(modal, /<Field label="Место захоронения" /);
  assert.ok(!modal.includes('или кладбище'));
});

test('текст в полях виден: формы шире, «Приватность» в половину, места во всю ширину', () => {
  // Замечание владельца 10.10, №2: «Участники дерева» обрезалось в трети
  // строки, длинные места («г. Новомосковск, Тульская Обл., Россия») — в
  // половине. Замер на домашней копии: всё помещается при ширине 1280.
  const add = readFileSync(new URL('../src/features/add-person/ui/AddPersonModal.tsx', import.meta.url), 'utf8');
  assert.match(add, /sm:max-w-2xl/, 'форма добавления шириной 2xl');
  assert.match(modal, /sm:max-w-xl/, 'форма правки шириной xl (компактная, замечание 11.10)');
  assert.ok(!modal.includes('sm:grid-cols-3'), '«Приватность» не в трети строки');
  for (const field of ['birthPlace', 'deathPlace', 'burialPlace']) {
    const at = modal.indexOf(`register('${field}')`);
    assert.ok(modal.lastIndexOf('sm:col-span-2', at) > modal.lastIndexOf('</div>', at), `${field} — во всю ширину`);
  }
  for (const field of ['birthPlace', 'deathPlace']) {
    const at = add.indexOf(`register('${field}')`);
    assert.ok(add.lastIndexOf('sm:col-span-2', at) > add.lastIndexOf('</div>', at), `${field} в добавлении — во всю ширину`);
  }
});

test('форма правки компактная: мельче шрифт, поля и отступы, фото 48 px (замечание владельца 11.10)', () => {
  // «Сделай компактной, чтобы можно было выиграть место для добавления нужной
  // информации; она крупная в шрифте и размерам карточки».
  const inputClass = modal.match(/const inputClass =\s*'([^']+)'/)?.[1] ?? '';
  assert.match(inputClass, /text-\[13px\]/, 'шрифт полей 13 px');
  assert.match(inputClass, /py-1\.5/, 'поля ниже: вертикальный отступ 1.5');
  assert.match(inputClass, /px-2\.5/, 'поля уже: горизонтальный отступ 2.5');
  assert.match(modal, /<label className="block text-xs"/, 'подписи полей 12 px');
  assert.match(modal, /className="max-h-\[92vh\][^"]*\bp-4\b/, 'отступ окна 16 px');
  assert.match(modal, /<h2 id=\{titleId\} className="mb-0\.5 text-base font-semibold">/, 'заголовок 16 px');
  assert.match(modal, /h-12 w-12 shrink-0/, 'фото 48 px');
  assert.match(modal, /<form onSubmit=\{submit\} noValidate className="space-y-2">/, 'промежутки между строками 8 px');
  assert.ok(!/\bgap-3\b/.test(modal), 'расстояния между полями 8 px, а не 12');
  // Прежнее правило 10.10 «расширь, чтобы не обрезалось» не нарушено: «Приватность»
  // по-прежнему в половине строки, места — во всю ширину (проверено выше).
  assert.match(modal, /sm:grid-cols-2/);
});

test('в схеме формы нет служебных байтов, правило дат работает как прежде', async () => {
  // 03.10: в правиле дат стояли настоящие байты с кодами 0 и 31, и git считал
  // файл двоичным («Bin»). Теперь — экранированная запись \u0000-\u001f.
  const raw = readFileSync(new URL('../src/features/edit-person/model/schema.ts', import.meta.url));
  assert.ok(!raw.some((byte) => byte < 0x09 || (byte > 0x0d && byte < 0x20)), 'в файле остались служебные байты');
  const { editPersonSchema } = await import('../src/features/edit-person/model/schema.ts');
  const base = {
    givenName: 'Test', surname: '', patronymic: '', maidenName: '', sex: 'unknown', livingStatus: 'unknown',
    privacyStatus: 'tree_members', grandmaNumber: '', birthDatePrecision: 'exact', birthDay: '', birthMonth: '', birthYear: '',
    deathDatePrecision: 'exact', deathDay: '', deathMonth: '', deathYear: '', burialPlace: '',
    birthDate: '', birthPlace: '', deathDate: '', deathPlace: ''
  };
  assert.equal(editPersonSchema.safeParse({ ...base, birthDate: 'ок. 1912' }).success, true, 'обычная дата проходит');
  assert.equal(editPersonSchema.safeParse({ ...base, birthDate: 'ок.\u00011912' }).success, false, 'управляющий символ отклоняется');
});
