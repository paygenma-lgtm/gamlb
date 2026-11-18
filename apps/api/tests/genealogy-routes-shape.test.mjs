// Страховка шага 0 (модульный монолит): форма ответов GET /trees/:id/people
// и GET /trees/:id/relationships (genealogy.js:370, :1004). Эти два маршрута —
// источник данных экрана древа; при выделении модулей их контракт меняться
// не должен. Фиксируются: проверка доступа, состав полей SQL, фильтры
// deleted_at и видимости, маскирование живых для чужих, форма JSON-ответа.
//
// genealogy.js тянет пул pg без инъекции (genealogy.js:7, getDb), поэтому
// сквозной запрос без реальной БД невозможен — разбор текстовый, как в
// verify-email.test.mjs (handlerBody). Сквозные ответы — test:copy в Docker.
//
// Запуск: node --test apps/api/tests/genealogy-routes-shape.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// \r\n → \n: в Windows-копии с core.autocrlf разбор текста иначе ломается.
const source = readFileSync(new URL('../src/genealogy.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// Тело обработчика: от объявления маршрута до следующего router.<метод>.
function handlerBody(declaration) {
  const start = source.indexOf(declaration);
  assert.notEqual(start, -1, declaration + ' не найден в genealogy.js');
  const rest = source.slice(start + declaration.length);
  const next = rest.search(/\nrouter\.(get|post|patch|delete)\(/);
  return next === -1 ? rest : rest.slice(0, next);
}

test('GET /trees/:treeId/people: доступ, поля, фильтры и порядок зафиксированы', () => {
  const body = handlerBody("router.get('/trees/:treeId/people'");

  assert.match(body, /assertTreeRead\(req\.user\.id, treeId\(req\)\)/, 'список людей — только после проверки доступа к древу');

  // Состав выбираемых полей (genealogy.js:376-382).
  for (const field of [
    'p.id', 'p.number', 'p.tree_id', 'p.living_status', 'p.privacy_status', 'p.sex',
    'p.grandma_number', 'p.avatar_document_id', 'p.created_at',
    'n.given_name', 'n.surname', 'n.patronymic', 'n.maiden_name'
  ]) {
    assert.ok(body.includes(field), `поле ${field} должно выбираться из БД`);
  }
  assert.match(body, /b\.date_original as birth_date/, 'дата рождения отдаётся исходной строкой (не new Date)');
  assert.match(body, /d\.date_original as death_date/, 'дата смерти отдаётся исходной строкой');
  assert.match(body, /event_type='birth'/);
  assert.match(body, /event_type='death'/);
  assert.match(body, /event_type='burial'/);

  assert.match(body, /p\.deleted_at is null/, 'мягко удалённые не выдаются');
  assert.match(body, /visibilityCondition\('p', 2\)/, 'фильтр видимости обязателен');
  assert.match(body, /order by n\.surname,n\.given_name/, 'порядок списка зафиксирован');
  assert.match(body, /res\.json\(\{ people \}\)/, 'форма ответа — { people }');
});

test('GET /trees/:treeId/people: живой человек для чужого маскируется до фиксированного набора полей', () => {
  const body = handlerBody("router.get('/trees/:treeId/people'");

  assert.match(body, /if \(isOwner \|\| !isLiving\(row\)\) return row;/, 'владелец и умершие — без маскирования');
  // Маскированный объект (genealogy.js:411-421): ровно эти поля и ничего больше.
  const masked = body.match(/return \{([^}]+)privacyMasked: true\s*\}/);
  assert.ok(masked, 'ветка маскирования privacyMasked должна существовать');
  const keys = Array.from(masked[1].matchAll(/(\w+): row\.\w+/g), m => m[1]).sort();
  assert.deepEqual(keys, [
    'created_at', 'id', 'living_status', 'maiden_name', 'number', 'privacy_status', 'surname', 'tree_id'
  ], 'состав полей маскированного живого зафиксирован (имя, пол, даты и места скрыты)');
  for (const hidden of ['given_name', 'patronymic', 'sex', 'birth_date', 'death_date', 'birth_place', 'death_place', 'avatar_document_id']) {
    assert.equal(new RegExp(hidden + ': row\\.').test(masked[0]), false, `поле ${hidden} не должно утекать у живого для чужого`);
  }
});

test('GET /trees/:treeId/relationships: доступ, скрытые участники и свадьбы живых зафиксированы', () => {
  const body = handlerBody("router.get('/trees/:treeId/relationships'");

  assert.match(body, /assertTreeRead\(req\.user\.id, treeId\(req\)\)/, 'связи — только после проверки доступа к древу');
  assert.match(body, /join persons a on a\.id = r\.from_person_id/);
  assert.match(body, /join persons b on b\.id = r\.to_person_id/);
  assert.match(body, /r\.deleted_at is null and a\.deleted_at is null and b\.deleted_at is null/, 'мягко удалённые связи и люди не выдаются');
  assert.match(body, /visibilityCondition\('a', 2\)/, 'связь со скрытым участником не выдаётся (участник a)');
  assert.match(body, /visibilityCondition\('b', 2\)/, 'связь со скрытым участником не выдаётся (участник b)');
  assert.match(body, /order by r\.created_at/, 'порядок связей зафиксирован — не пересортировывать');

  // Свадьба пары с живым — не для чужих (genealogy.js:1025-1029).
  assert.match(body, /if \(tree\.is_owner \|\| bothNotLiving\) return relationship;/);
  assert.match(body, /marriage_date: null, marriage_place: null/, 'дата и место свадьбы живой пары скрываются от чужих');
  assert.match(body, /res\.json\(\{ relationships \}\)/, 'форма ответа — { relationships }');
});
