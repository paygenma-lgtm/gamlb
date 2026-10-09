// Проверка маппера графа на настоящем коде.
//
// `buildTreeGraph.ts` — чистая функция на TypeScript, и node её не исполняет.
// Компилятор уже есть в зависимостях пакета, поэтому два файла модуля
// переводятся в JavaScript во временный каталог и импортируются оттуда.
// Отдельная сборка ради тестов не нужна.
//
// Что проверяется: ровно те случаи, ради которых узел-союз и заводился —
// несколько браков, сводные братья, родитель-одиночка, цикл в данных и брак
// между родственниками.
//
// Запуск: node --test apps/web-tree/tests/family-graph.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-graph-'));

function compile(name) {
  const source = readFileSync(new URL(`../src/entities/family-graph/model/${name}.ts`, import.meta.url), 'utf8');
  const js = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
    })
    .outputText // node требует расширение в пути импорта, компилятор его не добавляет
    .replace(/from '\.\/types'/g, "from './types.js'");
  writeFileSync(join(outDir, `${name}.js`), js);
}

compile('types');
compile('buildTreeGraph');

const { buildTreeGraph, unionKeyOf } = await import(`file://${join(outDir, 'buildTreeGraph.js')}`);

function person(id) {
  return {
    id,
    treeId: 'tree',
    givenName: id,
    surname: '',
    fullName: id,
    sex: 'unknown',
    livingStatus: 'unknown',
    privacyStatus: 'private',
    avatar: { offsetX: 0, offsetY: 0, scale: 1 },
    createdAt: '2026-01-01'
  };
}

function link(id, from, to, type, extra = {}) {
  return { id, treeId: 'tree', fromPersonId: from, toPersonId: to, type, createdAt: '2026-01-01', ...extra };
}

/** Союз, в котором ровно этот набор партнёров. */
function unionOf(graph, partnerIds) {
  return [...graph.unions.values()].find(
    (union) => unionKeyOf(union.partners) === unionKeyOf(partnerIds)
  );
}

test('три брака одного мужчины дают три союза, дети не смешиваются', () => {
  const people = ['man', 'w1', 'w2', 'w3', 'c1', 'c2', 'c3'].map(person);
  const relationships = [
    link('m1', 'man', 'w1', 'spouse'),
    link('m2', 'man', 'w2', 'spouse'),
    link('m3', 'man', 'w3', 'spouse'),
    link('p1', 'man', 'c1', 'parent'),
    link('p2', 'w1', 'c1', 'parent'),
    link('p3', 'man', 'c2', 'parent'),
    link('p4', 'w2', 'c2', 'parent'),
    link('p5', 'man', 'c3', 'parent'),
    link('p6', 'w3', 'c3', 'parent')
  ];

  const graph = buildTreeGraph(people, relationships);

  assert.equal(graph.unions.size, 3, 'должно быть ровно три союза');
  assert.deepEqual(unionOf(graph, ['man', 'w1']).children, ['c1']);
  assert.deepEqual(unionOf(graph, ['man', 'w2']).children, ['c2']);
  assert.deepEqual(unionOf(graph, ['man', 'w3']).children, ['c3']);
  assert.equal(graph.persons.get('man').unionsAsPartner.length, 3);
});

test('ребро к ребёнку выходит из союза, а не из родителя', () => {
  const people = ['f', 'm', 'kid'].map(person);
  const graph = buildTreeGraph(people, [
    link('s', 'f', 'm', 'spouse'),
    link('p1', 'f', 'kid', 'parent'),
    link('p2', 'm', 'kid', 'parent')
  ]);

  const toChild = graph.edges.filter((edge) => edge.target === 'kid');
  assert.equal(toChild.length, 1, 'к ребёнку должно вести одно ребро');
  assert.equal(toChild[0].kind, 'child');
  assert.ok(graph.unions.has(toChild[0].source), 'ребро должно выходить из союза');

  const fromParents = graph.edges.filter((edge) => edge.source === 'f' || edge.source === 'm');
  assert.ok(
    fromParents.every((edge) => edge.kind === 'partner'),
    'от родителей идут только рёбра в союз'
  );
});

test('брак с общими детьми — один союз, а не два', () => {
  const graph = buildTreeGraph(['f', 'm', 'kid'].map(person), [
    link('s', 'f', 'm', 'spouse', { marriageDate: '1970-05-01' }),
    link('p1', 'f', 'kid', 'parent'),
    link('p2', 'm', 'kid', 'parent')
  ]);

  assert.equal(graph.unions.size, 1);
  const union = unionOf(graph, ['f', 'm']);
  assert.equal(union.origin, 'marriage+coparent');
  assert.equal(union.marriage.date, '1970-05-01');
});

test('бездетная пара тоже получает союз', () => {
  const graph = buildTreeGraph(['a', 'b'].map(person), [link('s', 'a', 'b', 'spouse')]);
  const union = unionOf(graph, ['a', 'b']);
  assert.ok(union, 'союз должен существовать');
  assert.equal(union.origin, 'marriage');
  assert.deepEqual(union.children, []);
});

test('родитель-одиночка: союз создаётся с одним партнёром', () => {
  const graph = buildTreeGraph(['mother', 'kid'].map(person), [link('p', 'mother', 'kid', 'parent')]);
  const union = unionOf(graph, ['mother']);
  assert.ok(union, 'союз должен создаваться и для одного родителя');
  assert.equal(union.isSingleParent, true);
  assert.deepEqual(union.children, ['kid']);
  assert.equal(graph.persons.get('kid').originUnion, union.id);
});

test('второй родитель переносит ребёнка в союз пары, а не плодит третий', () => {
  const before = buildTreeGraph(['f', 'kid'].map(person), [link('p1', 'f', 'kid', 'parent')]);
  const after = buildTreeGraph(['f', 'm', 'kid'].map(person), [
    link('p1', 'f', 'kid', 'parent'),
    link('p2', 'm', 'kid', 'parent')
  ]);

  assert.equal(before.unions.size, 1);
  assert.equal(after.unions.size, 1);
  assert.equal(after.persons.get('kid').originUnion, unionOf(after, ['f', 'm']).id);
});

test('связь персоны на саму себя не ломает граф и попадает в отчёт', () => {
  const graph = buildTreeGraph(['a'].map(person), [link('bad', 'a', 'a', 'parent')]);
  assert.equal(graph.unions.size, 0);
  assert.ok(graph.anomalies.some((item) => item.type === 'self-parent'));
});

test('цикл в данных помечается, но граф строится', () => {
  // a — родитель b, b — родитель a: человек оказался собственным предком.
  const graph = buildTreeGraph(['a', 'b'].map(person), [
    link('p1', 'a', 'b', 'parent'),
    link('p2', 'b', 'a', 'parent')
  ]);

  assert.equal(graph.unions.size, 2, 'оба родительства дают союзы');
  assert.ok(graph.edges.some((edge) => edge.isBackEdge), 'одно ребро должно быть помечено обратным');
  assert.ok(graph.anomalies.some((item) => item.type === 'cycle-broken'));
});

test('брак двоюродных помечается как пересечение ветвей', () => {
  // Общий предок — root; его дети s1 и s2; их дети c1 и c2 женятся.
  const people = ['root', 's1', 's2', 'c1', 'c2'].map(person);
  const graph = buildTreeGraph(people, [
    link('p1', 'root', 's1', 'parent'),
    link('p2', 'root', 's2', 'parent'),
    link('p3', 's1', 'c1', 'parent'),
    link('p4', 's2', 'c2', 'parent'),
    link('m', 'c1', 'c2', 'spouse')
  ]);

  assert.ok(
    graph.anomalies.some((item) => item.type === 'pedigree-collapse'),
    'брак двоюродных должен быть отмечен'
  );
  assert.ok(
    !graph.edges.some((edge) => edge.isBackEdge),
    'это не цикл: обратных рёбер быть не должно'
  );
});

test('граф детерминирован: порядок входных данных ничего не меняет', () => {
  const people = ['f', 'm', 'c1', 'c2'].map(person);
  const relationships = [
    link('s', 'f', 'm', 'spouse'),
    link('p1', 'f', 'c1', 'parent'),
    link('p2', 'm', 'c1', 'parent'),
    link('p3', 'f', 'c2', 'parent'),
    link('p4', 'm', 'c2', 'parent')
  ];

  const straight = buildTreeGraph(people, relationships);
  const reversed = buildTreeGraph([...people].reverse(), [...relationships].reverse());

  assert.deepEqual(
    reversed.edges.map((edge) => edge.id),
    straight.edges.map((edge) => edge.id)
  );
  assert.deepEqual(unionOf(reversed, ['f', 'm']).children, unionOf(straight, ['f', 'm']).children);
});

test('муж и жена — родители: ребёнок с одним записанным отцом идёт в союз пары', () => {
  // Решение владельца 03.10 (№12): «если они муж и жена, то естественно
  // родители детей». Helena записана женой Peter, но не матерью его детей —
  // на схеме линия к детям идёт из кольца пары. Данные не меняются.
  const people = ['peter', 'helena', 'johann', 'jacob'].map(person);
  const relationships = [
    link('s1', 'peter', 'helena', 'spouse'),
    link('p1', 'peter', 'johann', 'parent'),
    link('p2', 'peter', 'jacob', 'parent')
  ];
  const graph = buildTreeGraph(people, relationships);
  const couple = unionOf(graph, ['peter', 'helena']);
  assert.deepEqual([...couple.children].sort(), ['jacob', 'johann']);
  assert.equal(unionOf(graph, ['peter']), undefined, 'отдельного союза «Peter один» нет');
});

test('две жены: ребёнок — в браке, заключённом не позже его рождения; без дат — у отца одного', () => {
  const people = [person('man'), person('w1'), person('w2'),
    { ...person('a'), birthDate: '1950' }, { ...person('b'), birthDate: '12.05.1965' }, person('c')];
  const relationships = [
    link('s1', 'man', 'w1', 'spouse', { marriageDate: '1948' }),
    link('s2', 'man', 'w2', 'spouse', { marriageDate: '03.03.1960' }),
    link('p1', 'man', 'a', 'parent'),
    link('p2', 'man', 'b', 'parent'),
    link('p3', 'man', 'c', 'parent')
  ];
  const graph = buildTreeGraph(people, relationships);
  assert.deepEqual([...unionOf(graph, ['man', 'w1']).children], ['a'], '1950 — первый брак (1948)');
  assert.deepEqual([...unionOf(graph, ['man', 'w2']).children], ['b'], '1965 — второй брак (1960)');
  assert.deepEqual([...unionOf(graph, ['man']).children], ['c'], 'без даты рождения — от отца');
});

// С 09.10 пунктир — к прежним бракам, к последнему — сплошная (образец
// MyHeritage, решение владельца); до 09.10 было наоборот.
test('прежние браки помечены — к ним линия пунктиром; к последнему — сплошная', () => {
  const people = ['man', 'w1', 'w2', 'w3'].map(person);
  const relationships = [
    link('s1', 'man', 'w1', 'spouse', { marriageDate: '1950' }),
    link('s2', 'man', 'w2', 'spouse', { marriageDate: '1960' }),
    link('s3', 'man', 'w3', 'spouse', { marriageDate: '1970' })
  ];
  const graph = buildTreeGraph(people, relationships);
  assert.equal(unionOf(graph, ['man', 'w1']).isFormerMarriage, true);
  assert.equal(unionOf(graph, ['man', 'w2']).isFormerMarriage, true);
  assert.equal(unionOf(graph, ['man', 'w3']).isFormerMarriage, false);
});
