import { computeLayout, computeGenerations } from '../src/widgets/tree-canvas/model/layout.ts';

let failed = 0;

function check(name, condition, detail) {
  if (condition) {
    console.log(`  OK   ${name}`);
    return;
  }
  failed += 1;
  console.log(`  FAIL ${name}${detail === undefined ? '' : ` — ${detail}`}`);
}

function person(id, fullName) {
  return {
    id,
    treeId: 't1',
    givenName: fullName.split(' ')[0],
    surname: fullName.split(' ')[1] ?? '',
    fullName,
    sex: 'unknown',
    livingStatus: 'unknown',
    privacyStatus: 'private',
    avatar: { offsetX: 0, offsetY: 0, scale: 1 },
    createdAt: '2024-01-01'
  };
}

function rel(id, from, to, type) {
  return { id, treeId: 't1', fromPersonId: from, toPersonId: to, type, createdAt: '2024-01-01' };
}

const father = person('p1', 'Иван Петров');
const mother = person('p2', 'Анна Петрова');
const child = person('p3', 'Пётр Петров');
const people = [father, mother, child];

const baseRels = [
  rel('r1', 'p1', 'p3', 'parent'),
  rel('r2', 'p2', 'p3', 'parent'),
  rel('r3', 'p1', 'p2', 'spouse')
];

console.log('1. parent-связь персоны на саму себя');
{
  const withSelf = [...baseRels, rel('r4', 'p1', 'p1', 'parent')];
  const gens = computeGenerations(people, withSelf);
  const clean = computeGenerations(people, baseRels);
  const layout = computeLayout(people, withSelf);

  check('поколение не изменилось', gens.get('p1') === clean.get('p1'), `${gens.get('p1')} vs ${clean.get('p1')}`);
  check('петля не попала в parentLinks', !layout.parentLinks.some((l) => l.parentId === l.childId));
  check('число рёбер прежнее', layout.parentLinks.length === 2, String(layout.parentLinks.length));
}

console.log('2. spouse-связь персоны на саму себя');
{
  const withSelf = [...baseRels, rel('r4', 'p3', 'p3', 'spouse')];
  const layout = computeLayout(people, withSelf);
  const clean = computeLayout(people, baseRels);

  check('петля не попала в spousePairs', !layout.spousePairs.some(([a, b]) => a === b));
  check('число пар прежнее', layout.spousePairs.length === clean.spousePairs.length);
  check('координаты не изменились', JSON.stringify([...layout.positions].map(([id, p]) => [id, p.x, p.y]))
    === JSON.stringify([...clean.positions].map(([id, p]) => [id, p.x, p.y])));
}

console.log('3. sibling-связь персоны на саму себя');
{
  const withSelf = [...baseRels, rel('r4', 'p3', 'p3', 'sibling')];
  const layout = computeLayout(people, withSelf);
  const clean = computeLayout(people, baseRels);

  check('раскладка не изменилась', JSON.stringify([...layout.positions].map(([id, p]) => [id, p.x, p.y]))
    === JSON.stringify([...clean.positions].map(([id, p]) => [id, p.x, p.y])));
}

console.log('4. порядок входных данных не влияет на результат');
{
  const forward = computeLayout(people, baseRels);
  const reversed = computeLayout([...people].reverse(), [...baseRels].reverse());

  const asText = (layout) => JSON.stringify({
    positions: [...layout.positions].map(([id, p]) => [id, p.x, p.y]).sort(),
    parents: layout.parentLinks.map((l) => `${l.parentId}>${l.childId}`).sort(),
    spouses: layout.spousePairs.map(([a, b]) => [a, b].sort().join('|')).sort(),
    width: layout.width,
    height: layout.height
  });

  check('раскладка совпадает', asText(forward) === asText(reversed));
}

console.log('5. одинаковые имена упорядочены по id');
{
  const twinB = person('p9', 'Пётр Петров');
  const twinA = person('p4', 'Пётр Петров');
  const layout = computeLayout([twinB, twinA], []);
  const xOfA = layout.positions.get('p4')?.x ?? -1;
  const xOfB = layout.positions.get('p9')?.x ?? -1;

  check('меньший id стоит левее', xOfA < xOfB, `p4=${xOfA}, p9=${xOfB}`);
}

console.log(failed === 0 ? '\nВсе проверки пройдены.' : `\nПровалено проверок: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
