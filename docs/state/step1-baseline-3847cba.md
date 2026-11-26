# Шаг 1 плана: исходные замеры на нетронутом коде

Дата: 26.11.2026. Версия кода: `main` `3847cba2e16b39d5f31b77635e0e23e494380caf`. Код приложения, миграции и тесты не менялись.
План: «План работ GAMLB.md», шаг 1. «Да» владельца на план шага: 26.11.2026.

## Условия

- Стенд: тестовая копия `docker-compose.test.yml`, `http://localhost:8081`, запросы с того же ПК через nginx копии. Образы собраны 24.11.2026 после коммита `3847cba`; `src/server.js` в контейнере совпадает с `HEAD` по SHA-256 (остальные файлы не сверялись).
- ПК: Intel Core i7-9700K, Docker Desktop (8 CPU, 16,7 ГБ), Node 20.20.2 в контейнере api, PostgreSQL 16.14.
- База `gamlb_test` (не боевая), применено 38 миграций. До замера: `users` 9, `trees` 7, `persons` 513, `relationships` 856, `search_index` 513, `dna_profiles` 0.
- Синтетические данные на время замера: 10 подтверждённых пользователей; дерево 2 785 персон, 3 705 связей, 531 семья, 25 109 строк `person_closure` (построено `apps/api/scripts/benchmark-tree.mjs 2785 --keep`); 288 событий смерти и публичная видимость у этого дерева, чтобы поиск возвращал записи; `search_index` 3 298 строк.
- Размер дерева 2 785 взят из плана (`WORK_PLAN.md` п. 2.28), а не от владельца: размер самого большого реального дерева не получен.
- Три зачётных прогона подряд, 18:55–19:01 UTC. Время — полное время запроса на клиенте, включая чтение ответа. Запросы с ошибкой в зачётных прогонах: 0.

## Результаты (мс; три прогона)

| Метрика | Одновременно | Запросов в прогоне | p50 | p95 |
|---|---|---|---|---|
| Регистрация `POST /api/auth/register` | 1 | 20 | 325 / 316 / 324 | 350 / 323 / 391 |
| Регистрация | 10 | 20 | 2 790 / 2 796 / 2 811 | 4 043 / 4 026 / 4 681 |
| Вход `POST /api/auth/login` | 1 | 30 | 247 / 245 / 246 | 253 / 254 / 275 |
| Вход | 10 | 100 | 2 401 / 2 411 / 2 419 | 2 517 / 2 706 / 2 500 |
| Вход | 50 | 200 | 12 010 / 12 195 / 12 164 | 12 127 / 12 425 / 12 296 |
| Дерево `GET /trees/:id/people` (1,61 МБ) | 1 | 20 | 67 / 66 / 67 | 73 / 76 / 73 |
| Дерево `/people` | 10 | 50 | 351 / 356 / 343 | 536 / 489 / 620 |
| Дерево `GET /trees/:id/relationships` (1,28 МБ) | 1 | 20 | 52 / 52 / 51 | 56 / 54 / 55 |
| Дерево `/relationships` | 10 | 50 | 303 / 267 / 287 | 358 / 369 / 350 |
| Поиск `GET /api/search?lastName=…` (179 записей) | 5 | 80 | 27 / 21 / 23 | 42 / 28 / 29 |

Открытие дерева в браузере (`/tree/`, встроенный браузер VS Code, то же дерево, три открытия подряд):

| Метрика | Значения |
|---|---|
| Время до первой карточки | 1 091 / 509 / 471 мс |
| TTI (первая карточка и 5 с без задач длиннее 50 мс после неё) | 1 091 / 509 / 471 мс |
| Длинные задачи при открытии | одна, 181–209 мс |
| Карточек на экране | 6 из 2 785 |

Запросы базы без HTTP (вывод `benchmark-tree.mjs`, один запуск): `/people` 20,7 мс; `/relationships` 20,7 мс; `descendancy`, 4 поколения с супругами — 493,9 мс; `people-list`, страница с offset 1000 — 383,8 мс; остальные до 36 мс. Построение дерева скриптом: 55,9 с; `closure_rebuild_all`: 2,6 с.

## Что видно из цифр

- Время входа и регистрации растёт пропорционально числу одновременных запросов: вход 246 мс → 2,4 с при 10 → 12 с при 50. Пропускная способность входа — около 4 в секунду на один процесс api. Причина — блокирующий `bcryptjs` `[гипотеза, не проверено]`; это предмет шага 2б.
- Вид по умолчанию экрана дерева рисует 6 карточек, поэтому открытие занимает около секунды. Цифра плана «2 785 персон за 16 с» в этом замере не воспроизводилась: полная раскладка всего дерева не запускалась.
- Ответы `/people` и `/relationships` — 2,9 МБ на открытие дерева целиком.

## Не измерено

- Постановка ДНК в очередь: на стенде не заданы переменные `DNA_KMS_*`, загрузка файла ДНК невозможна без изменения Docker-окружения. Проверить нечем.
- Целевые показатели нагрузки и размер самого большого реального дерева от владельца не получены; сравнивать с целью нечем.
- Нагрузка «100 000 пользователей» не моделировалась: один ПК, один процесс api, до 50 одновременных запросов.
- Полная раскладка 2 785 персон на экране (режимы, показывающие всё дерево).

## Состояние стенда после замера

- Синтетическое дерево и все 170 синтетических аккаунтов удалены штатными функциями приложения (`DELETE /api/trees/:id`, `DELETE /api/account`). Счётчики вернулись к исходным: `users` 9, `trees` 7, `persons` 513, `relationships` 856, `search_index` 513; триггеры `family_members` включены.
- Остаток: в `login_events` 1 890 строк без пользователя; сколько из них было до замера, не зафиксировано. Не удалялись.
- В отброшенном пробном прогоне поиск возвращал 0 записей; в первом из четырёх прогонов регистрация получила 409 из-за повторного использования адресов скриптом. Оба прогона в таблицу не вошли.

## Приложение: скрипт замера

Запускался вне репозитория: `node step1-measure.mjs setup`, затем `run <номер>`, затем `cleanup`.

```js
// Замер шага 1 «Плана работ GAMLB»: только HTTP-запросы к тестовой копии http://localhost:8081.
// Режимы: setup | run <номер> | cleanup. Состояние (синтетические учётные записи) — bench-state.json рядом.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const BASE = 'http://localhost:8081';
const STATE = new URL('./bench-state.json', import.meta.url);
const API_CONTAINER = 'gamlb-test-api';

const load = () => JSON.parse(fs.readFileSync(STATE, 'utf8'));
const save = (s) => fs.writeFileSync(STATE, JSON.stringify(s, null, 2));

function pct(list, p) {
  const s = [...list].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}
function stats(samples) {
  const ok = samples.filter((x) => x.ok).map((x) => x.ms);
  const r = (v) => (v === undefined ? null : Math.round(v * 10) / 10);
  const statuses = {};
  for (const x of samples) statuses[x.status] = (statuses[x.status] || 0) + 1;
  return { n: samples.length, ok: ok.length, statuses, p50: r(pct(ok, 50)), p95: r(pct(ok, 95)), max: r(Math.max(...ok)) };
}

async function call(jar, method, path, body) {
  const headers = { origin: BASE };
  if (jar.size) headers.cookie = [...jar].map(([k, v]) => k + '=' + v).join('; ');
  if (method !== 'GET') {
    headers['x-csrf-token'] = jar.get('gamlb_csrf');
    if (body) headers['content-type'] = 'application/json';
  }
  const started = performance.now();
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  const ms = performance.now() - started;
  for (const c of res.headers.getSetCookie()) {
    const kv = c.split(';')[0];
    const i = kv.indexOf('=');
    jar.set(kv.slice(0, i), kv.slice(i + 1));
  }
  let json = null;
  try { json = JSON.parse(text); } catch { /* не JSON */ }
  return { status: res.status, ms, json, bytes: Buffer.byteLength(text) };
}

async function csrfJar() {
  const jar = new Map();
  const r = await call(jar, 'GET', '/api/csrf-token');
  if (r.status !== 200) throw new Error('csrf-token: ' + r.status);
  return jar;
}

// n задач с заданной одновременностью; task(i) возвращает { status, ms }.
async function pool(n, concurrency, expected, task) {
  const samples = [];
  let next = 0;
  async function worker() {
    while (next < n) {
      const i = next++;
      const r = await task(i);
      samples.push({ status: r.status, ms: r.ms, ok: r.status === expected, bytes: r.bytes });
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, n) }, worker));
  return samples;
}

function readCodes(sinceIso) {
  const out = execFileSync('docker', ['logs', API_CONTAINER, '--since', sinceIso],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  const codes = new Map();
  for (const m of out.matchAll(/→ (\S+) \|[^\n]*\n[^\n]*?(\d{6})/g)) codes.set(m[1], m[2]);
  return codes;
}

const reg = (csrf, email, password) =>
  call(new Map(csrf), 'POST', '/api/auth/register', { lastName: 'Bench', firstName: 'User', email, password });

async function verify(csrf, email, code) {
  const jar = new Map(csrf);
  const r = await call(jar, 'POST', '/api/auth/verify-email', { email, code });
  if (r.status !== 200) throw new Error('verify ' + email + ': ' + r.status);
  return jar;
}

async function login(csrf, email, password) {
  const jar = new Map(csrf);
  const r = await call(jar, 'POST', '/api/auth/login', { email, password });
  return { jar, status: r.status, ms: r.ms, bytes: r.bytes };
}

async function setup() {
  const stamp = Date.now().toString(36);
  const password = 'Bench-' + stamp + '-Pw1';
  const since = new Date(Date.now() - 5000).toISOString();
  const csrf = await csrfJar();
  const users = Array.from({ length: 10 }, (_, i) => `bench-${stamp}-u${i}@example.test`);
  for (const email of users) {
    const r = await reg(csrf, email, password);
    if (r.status !== 201) throw new Error('register ' + email + ': ' + r.status + ' ' + JSON.stringify(r.json));
  }
  await new Promise((r) => setTimeout(r, 1500));
  const codes = readCodes(since);
  let ownerId = null;
  for (const email of users) {
    const jar = await verify(csrf, email, codes.get(email));
    if (email === users[0]) ownerId = (await call(jar, 'GET', '/api/auth/me')).json.user.id;
  }
  save({ stamp, password, since, users, ownerId, regEmails: [] });
  console.log(JSON.stringify({ stamp, ownerId, users: users.length }));
}

async function run(k) {
  const state = load();
  const csrf = await csrfJar();
  const result = { run: k, startedAt: new Date().toISOString() };

  // Регистрация: 20 подряд и 20 при 10 одновременных. Каждая — новый адрес.
  const regEmail = (tag, i) => `bench-${state.stamp}-r${k}${tag}${i}@example.test`;
  for (const [tag, conc] of [['s', 1], ['c', 10]]) {
    const emails = Array.from({ length: 20 }, (_, i) => regEmail(tag, i));
    state.regEmails.push(...emails);
    save(state);
    result['register_c' + conc] = stats(await pool(20, conc, 201, (i) => reg(csrf, emails[i], state.password)));
  }

  // Вход: успешные входы 10 подтверждённых пользователей по кругу.
  for (const [n, conc] of [[30, 1], [100, 10], [200, 50]]) {
    result['login_c' + conc] = stats(await pool(n, conc, 200, (i) => login(csrf, state.users[i % 10], state.password)));
  }

  // Открытие дерева: серверная часть — два запроса экрана дерева.
  const owner = await login(csrf, state.users[0], state.password);
  const trees = (await call(owner.jar, 'GET', '/api/trees')).json.trees;
  const tree = trees.find((t) => String(t.name).startsWith('ЗАМЕРЫ'));
  if (!tree) throw new Error('дерево замеров не найдено');
  result.tree = { id: tree.id, people_count: tree.people_count };
  for (const [name, path] of [['people', '/people'], ['relationships', '/relationships']]) {
    for (const [n, conc] of [[20, 1], [50, 10]]) {
      const samples = await pool(n, conc, 200, () => call(owner.jar, 'GET', '/api/trees/' + tree.id + path));
      result[name + '_c' + conc] = { ...stats(samples), bytes: samples[0].bytes };
    }
  }

  // Поиск: 10 пользователей по 8 запросов (лимит 30 в минуту на пользователя), 5 одновременных.
  const sessions = [];
  for (const email of state.users) sessions.push((await login(csrf, email, state.password)).jar);
  const query = '/api/search?lastName=' + encodeURIComponent('Мартенс');
  let total = null;
  const searchSamples = await pool(80, 5, 200, async (i) => {
    const r = await call(sessions[i % 10], 'GET', query);
    if (r.json && total === null) total = r.json.total ?? (r.json.results ? r.json.results.length : null);
    return r;
  });
  result.search_c5 = { ...stats(searchSamples), total };

  result.finishedAt = new Date().toISOString();
  fs.writeFileSync(new URL(`./bench-run${k}.json`, import.meta.url), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}

async function cleanup() {
  const state = load();
  const csrf = await csrfJar();
  const report = { treeDeleted: null, accountsDeleted: 0, failed: [] };
  const owner = await login(csrf, state.users[0], state.password);
  if (owner.status === 200) {
    const trees = (await call(owner.jar, 'GET', '/api/trees')).json.trees;
    for (const t of trees.filter((x) => x.role === 'owner')) {
      report.treeDeleted = (await call(owner.jar, 'DELETE', '/api/trees/' + t.id)).status;
    }
  }
  const codes = readCodes(state.since);
  for (const email of [...state.users, ...state.regEmails]) {
    try {
      let jar;
      if (state.users.includes(email)) jar = (await login(csrf, email, state.password)).jar;
      else jar = await verify(csrf, email, codes.get(email));
      const r = await call(jar, 'DELETE', '/api/account', { password: state.password });
      if (r.status === 200) report.accountsDeleted++; else report.failed.push([email, r.status]);
    } catch (e) { report.failed.push([email, e.message]); }
  }
  console.log(JSON.stringify(report, null, 2));
}

const mode = process.argv[2];
if (mode === 'setup') await setup();
else if (mode === 'run') await run(Number(process.argv[3]));
else if (mode === 'cleanup') await cleanup();
else { console.error('setup | run <n> | cleanup'); process.exit(2); }
```
