// Загрузка фотографии в карточку человека (очередь 4.9, 25.09.2026).
//
// Что здесь проверяется и почему именно это. Загрузка на этом экране ходит
// мимо `apiFetch`: тот всегда упаковывает тело в JSON и ставит свой заголовок
// типа содержимого, а для файла нужно ровно обратное — тело уходит как есть,
// а заголовок с границей частей ставит браузер. Две ошибки здесь незаметны
// глазами и ломают загрузку целиком:
//
//   1. свой `Content-Type` у многочастного запроса — сервер не разберёт тело;
//   2. забытый `X-CSRF-Token` — ответ 403, файл не уходит. Старые страницы
//      получают заголовок от общего перехватчика `/csrf.js`, но этот экран
//      его не подключает.
//
// Ещё проверяется порядок вызовов: документ сначала загружается, и только
// потом назначается портретом — на сервере это два разных маршрута.
//
// Запуск: node --test apps/web-tree/tests/person-photo.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const client = readFileSync(new URL('../src/shared/api/client.ts', import.meta.url), 'utf8');
const photoApi = readFileSync(new URL('../src/features/person-photo/api/photoApi.ts', import.meta.url), 'utf8');
const button = readFileSync(new URL('../src/features/person-photo/ui/PersonPhotoButton.tsx', import.meta.url), 'utf8');
const drawer = readFileSync(new URL('../src/widgets/person-drawer/ui/PersonDrawer.tsx', import.meta.url), 'utf8');
const editModal = readFileSync(new URL('../src/features/edit-person/ui/EditPersonModal.tsx', import.meta.url), 'utf8');

/** Тело функции по имени: от `export ... name(` до строки, где скобка закрылась. */
function functionBody(source, name) {
  const start = source.indexOf(`function ${name}`);
  assert.notEqual(start, -1, `в исходнике нет функции ${name}`);
  let depth = 0;
  let seen = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') {
      depth += 1;
      seen = true;
    } else if (ch === '}') {
      depth -= 1;
      if (seen && depth === 0) return source.slice(start, i + 1);
    }
  }
  assert.fail(`не удалось выделить тело ${name}`);
}

test('многочастный запрос уходит без своего Content-Type', () => {
  const body = functionBody(client, 'performUpload');
  assert.match(body, /body: form/, 'тело должно уходить как есть, без JSON.stringify');
  assert.doesNotMatch(body, /'Content-Type'/, 'свой Content-Type ломает разбор многочастного тела');
  assert.doesNotMatch(body, /JSON\.stringify/);
});

test('загрузка файла несёт токен защиты и повторяется при его отказе', () => {
  const upload = functionBody(client, 'apiUpload');
  assert.match(upload, /ensureCsrfToken\(false\)/, 'токен должен браться перед запросом');
  assert.match(upload, /isCsrfRejection/, 'отказ по токену должен распознаваться');
  assert.match(upload, /ensureCsrfToken\(true\)/, 'после отказа токен обновляется');
  const performUpload = functionBody(client, 'performUpload');
  assert.match(performUpload, /'X-CSRF-Token': csrfToken/);
});

test('файл уходит теми же полями, что принимает сервер', () => {
  // `genealogy.js`: `upload.single('file')` и `const { personId } = req.body`.
  assert.match(photoApi, /form\.append\('file', file\)/);
  assert.match(photoApi, /form\.append\('personId', personId\)/);
  assert.match(photoApi, /\/trees\/\$\{treeId\}\/documents/);
});

test('портрет назначается отдельным вызовом после загрузки', () => {
  assert.match(photoApi, /\/trees\/\$\{treeId\}\/people\/\$\{personId\}\/avatar/);
  assert.match(photoApi, /method: 'PATCH'/);
  // Кадрирование по умолчанию: снимок по центру без увеличения. Значения
  // обязаны лежать в границах, которые принимает `avatarSchema` на сервере.
  assert.match(photoApi, /offsetX: 50/);
  assert.match(photoApi, /offsetY: 50/);
  assert.match(photoApi, /scale: 100/);

  const upload = button.indexOf('uploadDocument');
  const avatar = button.indexOf('setAvatar(');
  assert.ok(upload !== -1 && avatar !== -1, 'кнопка должна звать оба шага');
  assert.ok(upload < avatar, 'портрет назначается после загрузки, а не до');
});

test('после загрузки список людей перечитывается', () => {
  // Без этого фотография появится только после перезагрузки страницы:
  // карточка на холсте, панель и список персон читают один и тот же запрос.
  assert.match(button, /invalidateQueries\(\{ queryKey: personKeys\.all\(person\.treeId\) \}\)/);
});

test('предел размера совпадает с серверным', () => {
  // `multer`: limits.fileSize = 25 * 1024 * 1024. Проверка на стороне экрана
  // нужна, чтобы не гонять зря двадцать мегабайт ради ответа 413.
  assert.match(button, /MAX_BYTES = 25 \* 1024 \* 1024/);
  assert.match(button, /file\.size > MAX_BYTES/);
});

test('ошибка показывается словами, а не кодом', () => {
  assert.match(button, /UNSUPPORTED_FILE_TYPE/);
  assert.match(button, /role="alert"/);
});

test('повторный выбор того же файла снова срабатывает', () => {
  // Без сброса значения второй выбор того же файла не даёт события change,
  // и кнопка выглядит сломанной.
  assert.match(button, /event\.target\.value = ''/);
});

test('кнопка стоит и в панели человека, и в форме правки', () => {
  assert.match(drawer, /<PersonPhotoButton person=\{person\}/);
  assert.match(editModal, /<PersonPhotoButton person=\{person\}/);
});
