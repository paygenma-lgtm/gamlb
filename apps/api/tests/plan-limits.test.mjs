import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { checkPlanLimit, PlanLimitError } from '../src/planLimits.js';

const genealogySource = readFileSync(new URL('../src/genealogy.js', import.meta.url), 'utf8');
const serverSource = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');

test('бесплатный план ограничивает число деревьев', () => {
  const result = checkPlanLimit(
    { max_trees: 1, max_people: 100 },
    { trees: 1, persons: 10 },
    'trees'
  );
  assert.equal(result?.resource, 'trees');
  assert.equal(result?.limit, 1);
  assert.equal(result?.current, 1);
});

test('лимит персоны учитывает добавление и не блокирует при свободном месте', () => {
  assert.equal(checkPlanLimit(
    { max_trees: 5, max_people: 100 },
    { trees: 1, persons: 99 },
    'persons',
    1
  ), null);

  const result = checkPlanLimit(
    { max_trees: 5, max_people: 100 },
    { trees: 1, persons: 100 },
    'persons',
    1
  );
  assert.equal(result?.resource, 'persons');
  assert.equal(result?.limit, 100);
  assert.equal(result?.current, 100);
});

test('null и отсутствие лимита означают отсутствие ограничения', () => {
  assert.equal(checkPlanLimit(null, { trees: 100, persons: 10000 }, 'trees'), null);
  assert.equal(checkPlanLimit({ max_trees: null, max_people: null }, { trees: 100, persons: 10000 }, 'trees'), null);
});

test('ошибка лимита имеет стабильный код и данные лимита', () => {
  const error = new PlanLimitError('persons', 100, 100);
  assert.equal(error.status, 403);
  assert.equal(error.code, 'PLAN_LIMIT_REACHED');
  assert.equal(error.resource, 'persons');
  assert.equal(error.limit, 100);
  assert.equal(error.current, 100);
});

test('лимиты подключены к созданию деревьев, персон и GEDCOM', () => {
  const treeStart = genealogySource.indexOf("router.post('/trees'");
  const treeEnd = genealogySource.indexOf("});\nrouter", treeStart);
  assert.ok(treeStart >= 0);
  assert.match(genealogySource.slice(treeStart, treeEnd), /assertPlanLimit\(c, req\.user\.id, 'trees'\)/);

  const personStart = genealogySource.indexOf("router.post('/trees/:treeId/people'");
  const personEnd = genealogySource.indexOf("});\nrouter", personStart);
  assert.match(genealogySource.slice(personStart, personEnd), /assertPlanLimit\(c, req\.user\.id, 'persons'\)/);

  const gedcomStart = genealogySource.indexOf("router.post('/trees/:treeId/import/gedcom'");
  const gedcomEnd = genealogySource.indexOf("});\nrouter", gedcomStart);
  assert.match(genealogySource.slice(gedcomStart, gedcomEnd), /assertPlanLimit\(c, req\.user\.id, 'persons', parsed\.people\.length\)/);
});

test('серверный обработчик лимита отдает resource, limit и current', () => {
  assert.match(serverSource, /error\.code === 'PLAN_LIMIT_REACHED'/);
  assert.match(serverSource, /resource: error\.resource/);
  assert.match(serverSource, /limit: error\.limit/);
  assert.match(serverSource, /current: error\.current/);
});
