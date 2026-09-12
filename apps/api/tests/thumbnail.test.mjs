// Тесты миниатюр фотографий персон.
//
// Проверяется само создание миниатюры и то, что кружок в карточке рисуется
// через <img> с миниатюрой, а полноразмерный файл остаётся для просмотра.
// База данных не нужна.
//
// Запуск: node --test apps/api/tests/thumbnail.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const THUMBNAIL_SIZE = 400;
const THUMBNAIL_QUALITY = 80;

const genealogy = await fs.readFile(new URL('../src/genealogy.js', import.meta.url), 'utf8');

// Тело одного маршрута genealogy.js: от строки с его адресом до следующего
// объявления маршрута. Раньше отрезалось фиксированное число символов —
// это ломалось при любом переформатировании файла.
function routeBody(marker) {
  const start = genealogy.indexOf(marker);
  assert.ok(start >= 0, `маршрут не найден: ${marker}`);
  const next = genealogy.indexOf('\nrouter.', start + marker.length);
  return genealogy.slice(start, next === -1 ? undefined : next);
}
const cabinet = await fs.readFile(new URL('../../web/src/main.jsx', import.meta.url), 'utf8');
const guest = await fs.readFile(new URL('../../web/index.html', import.meta.url), 'utf8');
const cabinetCss = await fs.readFile(new URL('../../web/src/styles.css', import.meta.url), 'utf8');
const rebuild = await fs.readFile(new URL('../scripts/rebuild-thumbnails.js', import.meta.url), 'utf8');
// Логика миниатюр вынесена из genealogy.js в utils/thumbnail.js (общая для
// документов и аватаров); проверки параметров смотрят туда.
const thumbnailUtil = await fs.readFile(new URL('../src/utils/thumbnail.js', import.meta.url), 'utf8');

// На Windows sharp (libvips) отпускает файл миниатюры не сразу, и удаление
// временной папки в finally падает с EBUSY. Это не ошибка кода миниатюр,
// а особенность платформы: пробуем несколько раз с паузой и не роняем тест
// из-за уборки — проверки к этому моменту уже выполнены.
async function removeTempDir(dir) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.rm(dir, { recursive: true, force: true });
      return;
    } catch (error) {
      if (error.code !== 'EBUSY' && error.code !== 'EPERM') throw error;
      await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
}

test('sharp объявлен зависимостью API', async () => {
  const pkg = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(pkg.dependencies.sharp, 'sharp не записан в package.json');
});

test('миниатюра уменьшает снимок целиком, сохраняя пропорции', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-thumb-'));
  try {
    const source = path.join(dir, 'photo.jpg');
    // Портретная пропорция 2:3. Обрезки быть не должно: кадрирование делает
    // браузер по avatar_offset_x/y, и оно рассчитано на целый снимок.
    await sharp({ create: { width: 2000, height: 3000, channels: 3, background: '#3a5a7a' } })
      .jpeg({ quality: 90 }).toFile(source);

    const target = path.join(dir, 'photo.jpg-thumb.webp');
    await sharp(source).rotate()
      .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: THUMBNAIL_QUALITY }).toFile(target);

    const meta = await sharp(target).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(Math.max(meta.width, meta.height), THUMBNAIL_SIZE, 'длинная сторона должна быть 400');
    // Пропорция сохранена: 2:3 остаётся 2:3, значит ничего не отрезано.
    const ratio = meta.width / meta.height;
    assert.ok(Math.abs(ratio - 2 / 3) < 0.01, 'пропорции изменились: снимок обрезан');

    const originalSize = (await fs.stat(source)).size;
    const thumbSize = (await fs.stat(target)).size;
    assert.ok(thumbSize < originalSize, 'миниатюра должна весить меньше оригинала');
  } finally {
    await removeTempDir(dir);
  }
});

test('маленький снимок не растягивается до 400', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gamlb-small-'));
  try {
    const source = path.join(dir, 'small.jpg');
    await sharp({ create: { width: 120, height: 90, channels: 3, background: '#555' } })
      .jpeg().toFile(source);
    const target = path.join(dir, 'small.jpg-thumb.webp');
    await sharp(source).rotate()
      .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: THUMBNAIL_QUALITY }).toFile(target);
    const meta = await sharp(target).metadata();
    assert.equal(meta.width, 120, 'мелкий снимок не должен увеличиваться');
    assert.equal(meta.height, 90);
  } finally {
    await removeTempDir(dir);
  }
});

test('миниатюра создаётся тем же запросом загрузки, без фонового обработчика', () => {
  const uploadStart = genealogy.indexOf("router.post('/trees/:treeId/documents'");
  assert.ok(uploadStart > -1, 'маршрут загрузки не найден');
  const uploadBody = genealogy.slice(uploadStart, genealogy.indexOf('router.get', uploadStart));
  assert.match(uploadBody, /makeThumbnail\(req\.file\.path, req\.file\.mimetype(, '[a-z]+')?\)/,
    'миниатюра не создаётся при загрузке');
  assert.match(uploadBody, /thumbnail_path/, 'путь миниатюры не сохраняется');
});

test('оригинал не изменяется и хранится отдельным полем', () => {
  assert.match(thumbnailUtil, /const target = filePath \+ '-thumb\.webp'/,
    'миниатюра должна быть отдельным файлом');
  assert.ok(!/storage_path\s*=\s*thumbnail/.test(genealogy), 'путь к оригиналу перезаписывается');
  // Просмотр документа целиком по-прежнему отдаёт оригинал.
  const fileRoute = routeBody("documents/:documentId/file'");
  assert.match(fileRoute, /doc\.storage_path/, 'просмотр документа больше не отдаёт оригинал');
});

test('удаление документа убирает и миниатюру', () => {
  const deleteRoute = routeBody("router.delete('/trees/:treeId/documents/:documentId'");
  assert.match(deleteRoute, /returning storage_path, thumbnail_path/);
  assert.match(deleteRoute, /rows\[0\]\.thumbnail_path/);
});

test('старые документы без миниатюры отдают оригинал', () => {
  const thumbRoute = routeBody("documents/:documentId/thumbnail'");
  assert.match(thumbRoute, /useThumb \? doc\.thumbnail_path : doc\.storage_path/);
});

test('кружок карточки берёт миниатюру, а не оригинал', () => {
  assert.match(cabinet, /function avatarPhotoUrl[\s\S]{0,240}\/thumbnail/,
    'кабинет: кружок по-прежнему берёт оригинал');
  assert.match(cabinet, /function avatarFullUrl[\s\S]{0,240}\/file/,
    'кабинет: нет отдельного адреса полноразмерного файла');
  const guestThumbs = (guest.match(/avatar_document_id \+ '\/thumbnail'/g) || []).length;
  assert.equal(guestThumbs, 2, 'на главной должны быть переведены оба кружка');
});

test('аватар рисуется через <img> внутри круга с обрезкой', () => {
  assert.ok(!/backgroundImage: 'url\(' \+ url/.test(cabinet), 'кабинет: остался фон вместо <img>');
  assert.match(cabinet, /<img src=\{url\} style=\{imageStyle\}/, 'кабинет: нет элемента изображения');
  assert.match(cabinetCss, /\.person-avatar\.avatar-photo\{[^}]*overflow:hidden/,
    'кабинет: у круга нет обрезки');
  assert.match(cabinetCss, /\.person-avatar\.avatar-photo>img\{[^}]*object-fit:cover/,
    'кабинет: картинка не заполняет круг');
  assert.ok(!/ht-avatar-photo" style="background-image/.test(guest), 'главная: остался фон вместо <img>');
  assert.match(guest, /\.ht-avatar-photo > img \{[^}]*object-fit: cover/, 'главная: картинка не заполняет круг');
});

test('размеры кружков не изменились', () => {
  assert.match(cabinetCss, /\.person-avatar\{width:48px;height:48px/);
  assert.match(cabinetCss, /\.person-avatar\.large\{width:64px;height:64px/);
});

test('кадрирование сохранено: масштаб применяется к картинке, не к кругу', () => {
  assert.match(cabinet, /transform: 'scale\(' \+ \(\(person\.avatar_scale \|\| 100\) \/ 100\)/,
    'кабинет: avatar_scale больше не применяется');
  assert.match(cabinet, /objectPosition: \(person\.avatar_offset_x \|\| 50\)/,
    'кабинет: смещение кадра потеряно');
  assert.match(guest, /transform:scale\(' \+ \(\(p\.avatar_scale \|\| 100\) \/ 100\)/,
    'главная: avatar_scale больше не применяется');
});

test('кадрирование открывает полноразмерный файл', () => {
  assert.match(guest, /documents\/' \+ documentId \+ '\/file'/,
    'редактор кадрирования должен работать с оригиналом');
});

test('ремонтный скрипт использует те же параметры миниатюры, что и загрузка', () => {
  assert.match(rebuild, /const THUMBNAIL_SIZE = 400;/);
  assert.match(rebuild, /const THUMBNAIL_QUALITY = 80;/);
  assert.match(rebuild, /fit: 'inside', withoutEnlargement: true/);
  // Обрезка в миниатюре запрещена: она ломает кадрирование по avatar_offset_x/y.
  assert.ok(!/position: 'attention'/.test(rebuild), 'ремонтный скрипт обрезает снимок');
  assert.ok(!/position: 'attention'/.test(thumbnailUtil), 'загрузка обрезает снимок');
  assert.match(thumbnailUtil, /fit: 'inside', withoutEnlargement: true/);
  assert.match(rebuild, /\.webp\(\{ quality: THUMBNAIL_QUALITY \}\)/);
  // Параметры должны совпадать с обычной загрузкой.
  assert.match(thumbnailUtil, /export const THUMBNAIL_SIZE = 400;/);
  assert.match(thumbnailUtil, /export const THUMBNAIL_QUALITY = 80;/);
});

test('ремонтный скрипт запускается только вручную', async () => {
  const compose = await fs.readFile(new URL('../../../docker-compose.yml', import.meta.url), 'utf8');
  const pkg = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const server = await fs.readFile(new URL('../src/server.js', import.meta.url), 'utf8');
  const migrate = await fs.readFile(new URL('../scripts/migrate.js', import.meta.url), 'utf8');
  for (const [name, text] of [['docker-compose', compose], ['server.js', server], ['migrate.js', migrate]]) {
    assert.ok(!/rebuild-thumbnails/.test(text), 'автозапуск найден в ' + name);
  }
  for (const script of Object.values(pkg.scripts || {})) {
    assert.ok(!/rebuild-thumbnails/.test(script), 'автозапуск найден в npm scripts');
  }
});

test('ремонтный скрипт по умолчанию ничего не пишет', () => {
  assert.match(rebuild, /const shouldApply = argv\.includes\('--apply'\)/);
  // Обновление записи возможно только в режиме записи.
  const applyBlock = rebuild.slice(rebuild.indexOf('if (!shouldApply)'));
  assert.match(applyBlock.slice(0, 400), /stats\.planned \+= 1;\s*continue;/);
});

test('ремонтный скрипт идемпотентен и не трогает оригинал', () => {
  assert.match(rebuild, /if \(!force && doc\.thumbnail_path && await exists\(doc\.thumbnail_path\)\)/);
  assert.ok(!/fs\.rm|unlink/.test(rebuild), 'скрипт не должен ничего удалять');
  assert.ok(!/update documents set storage_path/.test(rebuild), 'путь к оригиналу не должен меняться');
  assert.match(rebuild, /update documents set thumbnail_path = \$1 where id = \$2/);
});

test('ошибка на одном файле не останавливает прогон', () => {
  const loop = rebuild.slice(rebuild.indexOf('for (const doc of candidates)'));
  assert.match(loop, /catch \(error\) \{[\s\S]{0,200}stats\.failed \+= 1;[\s\S]{0,200}errors\.push/);
  assert.ok(!/throw error/.test(loop.slice(0, 2000)), 'ошибка файла не должна прерывать цикл');
});

test('ремонтный скрипт умеет пересоздавать существующие миниатюры', () => {
  assert.match(rebuild, /const force = argv\.includes\('--force'\)/);
  // Без --force существующая миниатюра пропускается, с ним — создаётся заново.
  assert.match(rebuild, /if \(!force && doc\.thumbnail_path && await exists\(doc\.thumbnail_path\)\)/);
});
