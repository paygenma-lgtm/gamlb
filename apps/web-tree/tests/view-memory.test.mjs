// Память вида древа после обновления страницы.
//
// Замечание владельца 04.10.2026: «при обновлении страницы, не важно где ты
// находишься, возвращает к главной персоне — так быть не должно». Решение:
// вид восстанавливается только при обновлении страницы (F5, кнопка, меню
// мыши); новый вход, новая вкладка и переход по ссылке — стартовый вид.
//
// Запуск: node --test apps/web-tree/tests/view-memory.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  saveView,
  loadView,
  clearView,
  parseView,
  viewKey,
  isReloadNavigation,
  viewFitsPeople
} = await import('../src/shared/model/viewMemory.ts');

/** Хранилище в памяти — как `sessionStorage`. */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map
  };
}

const VIEW = {
  lineFor: 'peter-1911',
  lineMode: 'clan',
  genUp: 3,
  genDown: 3,
  showCousins: false,
  selectedPersonId: 'johann-1939',
  view: 'canvas',
  chartRootId: null,
  collapsedIds: ['jacob-1955'],
  viewport: { x: -120.5, y: 40, zoom: 0.8 },
  album: false
};

test('вид записывается и после «обновления» читается тем же', () => {
  const storage = memoryStorage();
  saveView(storage, 'tree-a', VIEW);
  assert.deepEqual(loadView(storage, 'tree-a'), VIEW);
});

test('у каждого дерева свой вид', () => {
  const storage = memoryStorage();
  saveView(storage, 'tree-a', VIEW);
  assert.equal(loadView(storage, 'tree-b'), null);
  saveView(storage, 'tree-b', { ...VIEW, lineFor: null, view: 'persons' });
  assert.equal(loadView(storage, 'tree-a').lineFor, 'peter-1911');
  assert.equal(loadView(storage, 'tree-b').view, 'persons');
});

test('схема предков и камера без записи тоже восстанавливаются', () => {
  const storage = memoryStorage();
  const chart = { ...VIEW, view: 'ancestors', chartRootId: 'gennadi-1966', viewport: null };
  saveView(storage, 'tree-a', chart);
  assert.deepEqual(loadView(storage, 'tree-a'), chart);
});

// Решение владельца 04.10: вид «Альбом» тоже переживает обновление страницы.
test('«Альбом» запоминается; запись без него — «Древо»', () => {
  const storage = memoryStorage();
  saveView(storage, 'tree-a', { ...VIEW, album: true });
  assert.equal(loadView(storage, 'tree-a').album, true);
  const { album, ...old } = VIEW;
  storage.setItem(viewKey('tree-a'), JSON.stringify(old));
  assert.equal(loadView(storage, 'tree-a').album, false);
  storage.setItem(viewKey('tree-a'), JSON.stringify({ ...VIEW, album: 'yes' }));
  assert.equal(loadView(storage, 'tree-a'), null);
});

test('испорченная или чужая запись — стартовый вид, а не ошибка', () => {
  const storage = memoryStorage();
  for (const raw of [
    'не json',
    'null',
    '[]',
    JSON.stringify({ ...VIEW, lineMode: 'нет такого' }),
    JSON.stringify({ ...VIEW, view: 'admin' }),
    JSON.stringify({ ...VIEW, genUp: -1 }),
    JSON.stringify({ ...VIEW, collapsedIds: 'x' }),
    JSON.stringify({ ...VIEW, viewport: { x: 1, y: 2, zoom: 0 } }),
    JSON.stringify({ ...VIEW, selectedPersonId: 42 })
  ]) {
    storage.setItem(viewKey('tree-a'), raw);
    assert.equal(loadView(storage, 'tree-a'), null, raw);
  }
  assert.equal(parseView(null), null);
});

test('без хранилища (приватный режим, запрет) — ничего не падает', () => {
  assert.doesNotThrow(() => saveView(null, 'tree-a', VIEW));
  assert.equal(loadView(null, 'tree-a'), null);
  const broken = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {
      throw new Error('blocked');
    }
  };
  assert.doesNotThrow(() => saveView(broken, 'tree-a', VIEW));
  assert.equal(loadView(broken, 'tree-a'), null);
  assert.doesNotThrow(() => clearView(broken, 'tree-a'));
});

test('clearView забывает вид дерева', () => {
  const storage = memoryStorage();
  saveView(storage, 'tree-a', VIEW);
  clearView(storage, 'tree-a');
  assert.equal(loadView(storage, 'tree-a'), null);
});

// Решение владельца 04.10: только обновление страницы, не вход и не ссылка.
test('вид восстанавливается только при обновлении страницы', () => {
  assert.equal(isReloadNavigation([{ type: 'reload' }]), true);
  assert.equal(isReloadNavigation([{ type: 'navigate' }]), false);
  assert.equal(isReloadNavigation([{ type: 'back_forward' }]), false);
  assert.equal(isReloadNavigation([]), false);
});

test('человека из вида больше нет — стартовый вид', () => {
  const ids = new Set(['peter-1911', 'johann-1939']);
  assert.equal(viewFitsPeople(VIEW, ids), true);
  assert.equal(viewFitsPeople(VIEW, new Set(['peter-1911'])), false);
  assert.equal(viewFitsPeople({ ...VIEW, chartRootId: 'gone' }, ids), false);
  assert.equal(viewFitsPeople({ ...VIEW, lineFor: null, selectedPersonId: null }, new Set()), true);
});

test('экран древа читает вид только после обновления и только из памяти вкладки', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const app = read('../src/app/App.tsx');
  assert.match(app, /pageWasReloaded\(\)\s*\?\s*loadView\(sessionViewStorage\(\), treeId\)\s*:\s*null/);
  assert.match(app, /viewFitsPeople\(/);
  const memory = read('../src/shared/model/viewMemory.ts');
  assert.match(memory, /window\.sessionStorage/);
  assert.doesNotMatch(memory, /localStorage/);
  const canvas = read('../src/widgets/tree-canvas/ui/TreeCanvas.tsx');
  assert.match(canvas, /onMoveEnd=\{handleMoveEnd\}/);
  assert.match(canvas, /pendingViewport/);
  // Окна правки, меню «+», панель и поиск после обновления закрыты.
  const store = read('../src/shared/model/treeStore.ts');
  const restore = store.slice(store.indexOf('restoreView: (saved) =>'));
  assert.match(restore, /mode: 'idle'/);
  assert.match(restore, /ghostsOpen: false/);
  assert.match(restore, /drawerOpen: false/);
  assert.match(restore, /query: ''/);
});
