#!/usr/bin/env node
// Достройка миниатюр для фотографий, загруженных до появления миниатюр.
//
// Скрипт запускается только вручную. Он не подключён ни к docker compose up,
// ни к npm start, ни к migrate.js: обработка сотен изображений — долгая
// операция, и она не должна происходить сама во время обычного развёртывания.
//
// Использование:
//   node scripts/rebuild-thumbnails.js                — отчёт без записи (dry-run)
//   node scripts/rebuild-thumbnails.js --apply        — создать недостающие миниатюры
//   node scripts/rebuild-thumbnails.js --apply --force — пересоздать все, включая существующие
//                                                     (нужно после изменения параметров миниатюры)
//   node scripts/rebuild-thumbnails.js --apply --avatars-only
//                                                     — только фотографии, выбранные аватарами
//   node scripts/rebuild-thumbnails.js --apply --limit 50
//                                                     — обработать не более 50 файлов за прогон
//
// Оригинал никогда не изменяется и не удаляется: миниатюра кладётся отдельным
// файлом рядом, путь пишется в documents.thumbnail_path.
//
// Ошибка на одном файле не останавливает прогон: битый файл, отсутствующий
// на диске или неподдерживаемый формат попадают в отчёт, обработка продолжается.

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { getDb } from '../src/db.js';

// Те же параметры, что и при обычной загрузке в src/genealogy.js.
// При изменении менять в обоих местах — на это есть тест.
const THUMBNAIL_SIZE = 400;
const THUMBNAIL_QUALITY = 80;

const uploadDir = path.resolve(process.env.UPLOAD_DIR || './data/uploads');

/**
 * Существует ли файл.
 * @param {string|null|undefined} filePath
 * @returns {Promise<boolean>}
 */
async function exists(filePath) {
  if (!filePath) return false;
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Кандидаты на достройку ищутся запросом к базе, а не обходом каталога:
 * в каталоге лежат и документы, и сырые файлы ДНК, и файлы GEDCOM, а связь
 * файла с записью и с персоной известна только базе.
 *
 * Берутся изображения, у которых миниатюры нет. Записи, где путь миниатюры
 * записан, но файл на диске пропал, тоже попадают сюда: это тот же ремонт.
 */
async function findCandidates({ avatarsOnly, limit }) {
  const conditions = [
    "d.mime_type like 'image/%'"
  ];
  if (avatarsOnly) {
    conditions.push('exists (select 1 from persons p where p.avatar_document_id = d.id)');
  }
  const limitClause = limit ? ' limit ' + Number(limit) : '';
  const { rows } = await getDb().query(
    `select d.id, d.tree_id, d.original_name, d.mime_type, d.storage_path, d.thumbnail_path,
            exists (select 1 from persons p where p.avatar_document_id = d.id) as is_avatar
       from documents d
      where ${conditions.join(' and ')}
      order by d.created_at asc${limitClause}`);
  return rows;
}

/**
 * Создаёт миниатюру рядом с оригиналом.
 * @returns {Promise<string>} путь к созданному файлу
 */
async function buildThumbnail(sourcePath) {
  const target = sourcePath + '-thumb.webp';
  await sharp(sourcePath)
    .rotate()
    .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: THUMBNAIL_QUALITY })
    .toFile(target);
  return target;
}

async function main() {
  const argv = process.argv.slice(2);
  const shouldApply = argv.includes('--apply');
  const avatarsOnly = argv.includes('--avatars-only');
  // Перезапись существующих миниатюр. Нужна, когда изменились параметры
  // их создания: без неё скрипт пропустит уже созданные файлы.
  const force = argv.includes('--force');
  const limitIndex = argv.indexOf('--limit');
  const limit = limitIndex >= 0 && argv[limitIndex + 1] ? Number.parseInt(argv[limitIndex + 1], 10) : null;

  console.log(`Каталог файлов: ${uploadDir}`);
  console.log(shouldApply ? 'Режим: ЗАПИСЬ (--apply)' : 'Режим: отчёт без записи (dry-run)');
  if (avatarsOnly) console.log('Отбор: только фотографии, выбранные аватарами персон');
  if (limit) console.log(`Ограничение: не более ${limit} файлов за прогон`);
  if (force) console.log('Перезапись: существующие миниатюры будут созданы заново (--force)');

  const candidates = await findCandidates({ avatarsOnly, limit });
  console.log(`\nИзображений в базе по условию отбора: ${candidates.length}`);

  const stats = { processed: 0, skipped: 0, failed: 0, planned: 0 };
  const errors = [];

  for (const doc of candidates) {
    const label = `${doc.original_name} (${doc.id})`;

    // Идемпотентность: путь записан и файл на месте — трогать нечего.
    // С ключом --force проверка пропускается и миниатюра создаётся заново.
    if (!force && doc.thumbnail_path && await exists(doc.thumbnail_path)) {
      stats.skipped += 1;
      continue;
    }

    if (!await exists(doc.storage_path)) {
      stats.failed += 1;
      errors.push(`${label}: оригинал не найден на диске (${doc.storage_path})`);
      continue;
    }

    if (!shouldApply) {
      stats.planned += 1;
      continue;
    }

    try {
      const target = await buildThumbnail(doc.storage_path);
      await getDb().query('update documents set thumbnail_path = $1 where id = $2', [target, doc.id]);
      stats.processed += 1;
    } catch (error) {
      // Один битый файл не должен останавливать весь прогон.
      stats.failed += 1;
      errors.push(`${label}: ${error.message}`);
    }
  }

  console.log('');
  if (shouldApply) {
    console.log(`Обработано: ${stats.processed}`);
  } else {
    console.log(`Будет обработано: ${stats.planned}`);
  }
  console.log(`Пропущено (миниатюра уже есть): ${stats.skipped}`);
  console.log(`Ошибок: ${stats.failed}`);

  if (errors.length > 0) {
    console.log('\nПеречень ошибок:');
    for (const message of errors) console.log('  x ' + message);
  }

  if (!shouldApply && stats.planned > 0) {
    console.log('\nЗапись не производилась. Для создания миниатюр запустите с ключом --apply.');
  }

  // Ошибки не считаются провалом прогона: часть файлов может быть утеряна
  // задолго до этого скрипта. Ненулевой код возврата ставится только тогда,
  // когда не удалось ничего, хотя работа была.
  if (shouldApply && stats.processed === 0 && stats.failed > 0) process.exitCode = 1;
}

main()
  .catch(error => {
    console.error('Ошибка скрипта:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try { await getDb().end(); } catch { /* пул мог не открываться */ }
  });
