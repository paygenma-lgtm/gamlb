// Проверка чистых функций раскладки и экспорта на собранном бандле логики.
import { computeGenerations, buildSpouseClusters, buildSpouseMap, computeLayout } from '../src/widgets/tree-canvas/model/layout.ts';
import { toGedcom, buildFamilies } from '../src/features/export-gedcom/lib/toGedcom.ts';

const p = (id, sex = 'unknown', extra = {}) => ({
  id, treeId: 't', givenName: id, surname: 'Тест', fullName: id + ' Тест',
  sex, livingStatus: 'unknown', privacyStatus: 'tree_members',
  avatar: { offsetX: 0, offsetY: 0, scale: 1 }, createdAt: '2026-01-01', ...extra
});
const r = (type, from, to, extra = {}) => ({ id: from + to, treeId: 't', fromPersonId: from, toPersonId: to, type, createdAt: '2026-01-01', ...extra });

// 1. Поколения: жена сына не должна уезжать в верхний ряд
const people = [p('Иоганн','male'), p('Геннадий','male'), p('Елена','female')];
const rels = [r('parent','Иоганн','Геннадий'), r('spouse','Геннадий','Елена')];
const gen = computeGenerations(people, rels);
console.log('поколения:', [...gen.entries()].map(([k,v]) => k+'='+v).join(' '));

// 2. Кластеры: жена в конце ряда подтягивается к мужу
const row = [p('муж'), p('а'), p('б'), p('жена')];
const sm = buildSpouseMap([r('spouse','муж','жена')]);
console.log('кластеры:', buildSpouseClusters(row, sm).map(c => '['+c.map(x=>x.id).join('+')+']').join(' '));

// 3. Координаты
const layout = computeLayout(people, rels);
console.log('координаты:', [...layout.positions.values()].map(v => v.person.id+'('+v.x+','+v.y+')').join(' '));
console.log('пар супругов:', layout.spousePairs.length, '| связей родитель-ребёнок:', layout.parentLinks.length);

// 4. GEDCOM
const famPeople = [p('Отец','male'), p('Мать','female'), p('Сын','male', { birthDate: '1966', birthPlace: 'Караганда' })];
const famRels = [r('spouse','Отец','Мать',{ marriageDate: '1960' }), r('parent','Отец','Сын'), r('parent','Мать','Сын')];
console.log('семей для GEDCOM:', buildFamilies(famPeople, famRels).length);
const ged = toGedcom(famPeople, famRels, 'Мартенс');
console.log('--- GEDCOM ---');
console.log(ged.replace(/\r\n/g,'\n').trim());

// 5. Экранирование переводов строк в GEDCOM
const evil = [p('Злой','male',{ birthPlace: 'Город\n0 @I9@ INDI\n1 NAME Подделка //' })];
const bad = toGedcom(evil, []);
// Считаем записи, а не подстроки: текст "0 @I9@ INDI" может законно уцелеть
// внутри значения после вырезания перевода строки — это данные, а не запись.
const injected = bad.replace(/\r\n/g, '\n');
console.log('\nзаписей INDI при попытке инъекции:', (injected.match(/^0 @[^@]+@ INDI$/gm)||[]).length, '(ожидается 1)');
