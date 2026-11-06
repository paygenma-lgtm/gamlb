/**
 * Поля поиска из адреса: `/search?firstName=…&lastName=…&birthYear=…`.
 *
 * Ссылку строит экран «Отношения» (пункт меню «Исследовать персону»). Берутся
 * только поля из белого списка, значения чистятся и ограничиваются по длине и
 * диапазону — всё остальное в адресе игнорируется. Ничего не пишется на сервер
 * и в историю запросов: запрос по человеку не должен оставлять его имя в браузере.
 */

const TEXT_FIELDS = {
  firstName: 100,
  lastName: 100,
  birthPlace: 200,
  deathPlace: 200,
  fatherName: 100,
  motherName: 100,
  spouseName: 100,
};

const YEAR_FIELDS = ['birthYear', 'deathYear'];
const YEAR_MIN = 1400;
const YEAR_MAX = 2100;

/** Какие поля прячутся за фишками формы и должны раскрыться, если заполнены. */
const CHIP_OF_FIELD = {
  fatherName: 'father',
  motherName: 'mother',
  spouseName: 'spouse',
  deathYear: 'death',
  deathPlace: 'death',
};

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanYear(value) {
  if (typeof value !== 'string' || !/^\d{4}$/.test(value.trim())) return '';
  const year = Number(value.trim());
  return year >= YEAR_MIN && year <= YEAR_MAX ? String(year) : '';
}

/**
 * Разбор строки адреса. Возвращает `{ filters, openChips }` или `null`, если в адресе
 * нет ни одного годного поля (тогда страница поиска открывается как обычно).
 */
export function prefillFromSearch(search) {
  let params;
  try {
    params = new URLSearchParams(typeof search === 'string' ? search : '');
  } catch {
    return null;
  }
  const filters = {};
  for (const [field, max] of Object.entries(TEXT_FIELDS)) {
    const value = cleanText(params.get(field), max);
    if (value) filters[field] = value;
  }
  for (const field of YEAR_FIELDS) {
    const value = cleanYear(params.get(field) ?? '');
    if (value) filters[field] = value;
  }
  const fields = Object.keys(filters);
  if (fields.length === 0) return null;
  const openChips = {};
  for (const field of fields) {
    const chip = CHIP_OF_FIELD[field];
    if (chip) openChips[chip] = true;
  }
  return { filters, openChips };
}
