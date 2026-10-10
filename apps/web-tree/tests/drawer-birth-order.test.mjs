// Дети в панели человека — по дате рождения, сверху старший (замечание
// владельца 10.10.2026). Даты — как в базе владельца.
//
// Запуск: node --test apps/web-tree/tests/drawer-birth-order.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const outDir = mkdtempSync(join(tmpdir(), 'gamlb-birth-order-'));
const compile = (path, target, rewrites = []) => {
  let js = ts.transpileModule(readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }).outputText;
  for (const [from, to] of rewrites) js = js.split(from).join(to);
  writeFileSync(join(outDir, target), js);
};
compile('features/edit-person/model/dateParts.ts', 'dateParts.js');
compile('widgets/person-drawer/model/birthOrder.ts', 'birthOrder.js', [
  ["from '@/features/edit-person/model/dateParts'", "from './dateParts.js'"]
]);
const { birthKey, byBirthOldestFirst } = await import(`file://${join(outDir, 'birthOrder.js')}`);

const people = (entries) => new Map(entries.map(([id, birthDate]) => [id, { id, birthDate }]));

test('дети Johann Martens #3: Peter 1961, Johann 1964, Gennadi 1966', () => {
  const byId = people([['gennadi', '27.08.1966'], ['johann', '11.02.1964'], ['peter', '10.12.1961']]);
  assert.deepEqual(byBirthOldestFirst(['gennadi', 'johann', 'peter'], byId), ['peter', 'johann', 'gennadi']);
});

test('разные записи дат: точная, GEDCOM, только год, «около»', () => {
  const byId = people([['a', '12 MAY 1939'], ['b', '1939'], ['c', 'ABT 1785'], ['d', '05.1939'], ['e', '01.05.1939']]);
  assert.deepEqual(byBirthOldestFirst(['a', 'b', 'c', 'd', 'e'], byId), ['c', 'b', 'd', 'e', 'a']);
});

test('без даты рождения — в конце, в прежнем порядке', () => {
  const byId = people([['x', undefined], ['y', '1990'], ['z', ''], ['w', '1985']]);
  assert.deepEqual(byBirthOldestFirst(['x', 'y', 'z', 'w'], byId), ['w', 'y', 'x', 'z']);
  assert.equal(birthKey(''), null);
});

test('панель сортирует детей этим порядком', () => {
  const drawer = readFileSync(new URL('../src/widgets/person-drawer/ui/PersonDrawer.tsx', import.meta.url), 'utf8');
  assert.match(drawer, /children: byBirthOldestFirst\(childrenOf\(person\.id, relationships\), byId\)/);
});
