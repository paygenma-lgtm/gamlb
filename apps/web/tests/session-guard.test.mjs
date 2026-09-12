// Тесты сторожа сессии (apps/web/session-guard.js).
//
// Файл написан для браузера и подключается тегом <script>, поэтому вместо
// импорта он выполняется в отдельном контексте с заглушками вместо окна,
// хранилища, часов и fetch. Проверяется ровно тот код, который уходит на
// сервер, — как и в tests/tree-logic.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const GUARD_PATH = join(here, '..', 'session-guard.js');
const source = readFileSync(GUARD_PATH, 'utf8');

// ── Заглушка браузера ────────────────────────────────────────────────────

function createEnvironment(options = {}) {
  const state = {
    now: 1_000_000,
    replaced: [],
    fetched: [],
    intervals: [],
    listeners: new Map(),
    storage: new Map(),
    sessionAlive: options.sessionAlive !== false,
    sessionFails: options.sessionFails === true
  };

  const sandbox = {
    INACTIVITY_LOGOUT_SECONDS: options.timeoutSeconds,
    location: {
      replace(url) { state.replaced.push(url); }
    },
    localStorage: {
      getItem(key) { return state.storage.has(key) ? state.storage.get(key) : null; },
      setItem(key, value) { state.storage.set(key, String(value)); }
    },
    addEventListener(type, handler) {
      if (!state.listeners.has(type)) state.listeners.set(type, []);
      state.listeners.get(type).push(handler);
    },
    removeEventListener(type, handler) {
      const list = state.listeners.get(type) || [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    },
    setInterval(fn) {
      state.intervals.push(fn);
      return state.intervals.length;
    },
    clearInterval(id) {
      if (id >= 1 && id <= state.intervals.length) state.intervals[id - 1] = null;
    },
    fetch(url, init) {
      state.fetched.push({ url, method: (init && init.method) || 'GET' });
      if (url === '/api/auth/me') {
        if (state.sessionFails) return Promise.reject(new Error('offline'));
        return Promise.resolve({ ok: state.sessionAlive });
      }
      return Promise.resolve({ ok: true });
    }
  };

  // Внутри контекста глобальным объектом становится сам sandbox, поэтому
  // ссылку window на себя нужно поставить явно — файл обращается к window.
  // Часы подменяются здесь же: время отсчёта задаётся тестом.
  sandbox.window = sandbox;
  sandbox.Date = { now: () => state.now };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'session-guard.js' });

  return {
    state,
    guard: sandbox.gamlbSessionGuard,
    fire(type, event) {
      for (const handler of state.listeners.get(type) || []) handler(event || {});
    },
    tick() {
      for (const fn of state.intervals) if (fn) fn();
    },
    advance(ms) { state.now += ms; }
  };
}

test('сторож не запущен: бездействие никого не выбрасывает', () => {
  const env = createEnvironment();
  assert.equal(env.guard.isActive(), false);
  env.advance(10 * 60 * 1000);
  env.tick();
  assert.deepEqual(env.state.replaced, []);
  assert.deepEqual(env.state.fetched, []);
});

test('после start() бездействие дольше таймаута приводит к выходу', async () => {
  const env = createEnvironment({ timeoutSeconds: 60 });
  env.guard.start();
  assert.equal(env.guard.isActive(), true);

  env.advance(59 * 1000);
  env.tick();
  assert.deepEqual(env.state.replaced, [], 'до истечения минуты никто не выходит');

  env.advance(2 * 1000);
  env.tick();
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(
    env.state.fetched,
    [{ url: '/api/auth/logout', method: 'POST' }],
    'сессия гасится на сервере'
  );
  assert.deepEqual(env.state.replaced, ['/'], 'страница уходит на форму входа');
  assert.equal(env.guard.isActive(), false, 'сторож выключается сам');
});

test('активность сбрасывает отсчёт', () => {
  const env = createEnvironment({ timeoutSeconds: 60 });
  env.guard.start();

  env.advance(50 * 1000);
  env.fire('mousemove');
  env.advance(50 * 1000);
  env.tick();

  assert.deepEqual(env.state.replaced, [], 'движение мыши продлило сессию');
});

test('каждое из пяти событий считается активностью', () => {
  for (const type of ['mousemove', 'keydown', 'click', 'scroll', 'touchstart']) {
    const env = createEnvironment({ timeoutSeconds: 60 });
    env.guard.start();
    env.advance(50 * 1000);
    env.fire(type);
    env.advance(50 * 1000);
    env.tick();
    assert.deepEqual(env.state.replaced, [], `событие ${type} должно продлевать сессию`);
  }
});

test('активность в соседней вкладке продлевает сессию', () => {
  const env = createEnvironment({ timeoutSeconds: 60 });
  env.guard.start();

  env.advance(50 * 1000);
  // Соседняя вкладка записала свою активность в общее хранилище.
  env.state.storage.set('gamlb_last_activity', String(env.state.now));
  env.advance(50 * 1000);
  env.tick();

  assert.deepEqual(env.state.replaced, [], 'вкладка с активностью держит сессию живой');
});

test('stop() выключает отсчёт', () => {
  const env = createEnvironment({ timeoutSeconds: 60 });
  env.guard.start();
  env.guard.stop();
  assert.equal(env.guard.isActive(), false);

  env.advance(10 * 60 * 1000);
  env.tick();
  assert.deepEqual(env.state.replaced, []);
});

test('возврат из кэша браузера с живой сессией оставляет человека на странице', async () => {
  const env = createEnvironment({ timeoutSeconds: 60, sessionAlive: true });
  env.guard.start();

  env.fire('pageshow', { persisted: true });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(env.state.fetched, [{ url: '/api/auth/me', method: 'GET' }]);
  assert.deepEqual(env.state.replaced, []);
  assert.equal(env.guard.isActive(), true);
});

test('возврат из кэша браузера после выхода уводит на форму входа', async () => {
  const env = createEnvironment({ timeoutSeconds: 60, sessionAlive: false });
  env.guard.start();

  env.fire('pageshow', { persisted: true });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(env.state.fetched, [{ url: '/api/auth/me', method: 'GET' }]);
  assert.deepEqual(env.state.replaced, ['/'], 'страница с чужими данными не остаётся на экране');
  assert.equal(env.guard.isActive(), false);
});

test('недоступный сервер при возврате из кэша тоже уводит на форму входа', async () => {
  const env = createEnvironment({ timeoutSeconds: 60, sessionFails: true });
  env.guard.start();

  env.fire('pageshow', { persisted: true });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(env.state.replaced, ['/']);
});

test('обычная навигация вперёд/назад ничего не меняет', async () => {
  const env = createEnvironment({ timeoutSeconds: 60, sessionAlive: false });
  env.guard.start();

  env.fire('pageshow', { persisted: false });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(env.state.fetched, [], 'сессия не перепроверяется без восстановления из кэша');
  assert.deepEqual(env.state.replaced, []);
});

test('на странице без сессии возврат из кэша ничего не делает', async () => {
  const env = createEnvironment({ sessionAlive: false });

  env.fire('pageshow', { persisted: true });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(env.state.fetched, []);
  assert.deepEqual(env.state.replaced, []);
});

test('значение по умолчанию — 1 час (3600 секунд, с 12.09.2026)', async () => {
  const env = createEnvironment({ timeoutSeconds: undefined });
  env.guard.start();

  env.advance(3599 * 1000);
  env.tick();
  assert.deepEqual(env.state.replaced, []);

  env.advance(2 * 1000);
  env.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(env.state.replaced, ['/']);
});
