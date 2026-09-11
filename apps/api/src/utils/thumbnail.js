// Создание миниатюр изображений.
//
// Модуль вынесен из genealogy.js: миниатюры нужны и документам дерева, и
// вложениям форума, а дублировать обработку sharp в двух местах означает
// получить два разных размера и два разных набора ошибок.
//
// Размер выбран под кружок в карточке персоны: сам кружок 48 пикселей, но
// дерево масштабируется CSS-преобразованием и на экранах с высокой плотностью
// пикселей нужен запас. 400 пикселей хватает на увеличение примерно вчетверо
// и при этом весит на порядок меньше оригинала. Ленте вложений форума этого
// размера тоже достаточно.
//
// Миниатюра — уменьшенная копия ВСЕГО снимка, без обрезки. Кадрирование делает
// браузер по avatar_offset_x/y и avatar_scale. Если обрезать ещё и здесь,
// смещения окажутся рассчитаны для одного изображения, а применены к другому,
// и кадр уедет.
//
// Оригинал не изменяется и не удаляется: он остаётся для просмотра документа.

import sharp from 'sharp';

export const THUMBNAIL_SIZE = 400;
export const THUMBNAIL_QUALITY = 80;

/**
 * Делает миниатюру рядом с оригиналом и возвращает путь к ней.
 * Возвращает null, если файл не изображение или обработать его не удалось:
 * неудачная миниатюра не должна ронять загрузку файла.
 *
 * @param {string} filePath путь к оригиналу на диске
 * @param {string} mimeType MIME-тип оригинала
 * @param {string} logLabel подпись источника в предупреждении журнала
 * @returns {Promise<string|null>}
 */
export async function makeThumbnail(filePath, mimeType, logLabel = 'thumbnail') {
  if (!mimeType || !mimeType.startsWith('image/')) return null;
  const target = filePath + '-thumb.webp';
  try {
    await sharp(filePath)
      .rotate() // учитываем поворот из EXIF, иначе портреты лягут набок
      .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: THUMBNAIL_QUALITY })
      .toFile(target);
    return target;
  } catch (error) {
    console.warn(`[${logLabel}] миниатюра не создана:`, error.message);
    return null;
  }
}
