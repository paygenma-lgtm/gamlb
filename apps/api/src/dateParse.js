// Дата для колонки date из свободного текста: первый год → «ГГГГ-01-01».
// Года 0000 в календаре и в PostgreSQL нет ('0000-01-01'::date → 22008, ответ 500,
// а в импорте GEDCOM откат всего файла), поэтому такой год даёт null; исходный
// текст остаётся в date_original.
export function parseDate(value) {
  const match = String(value || '').match(/(\d{4})/);
  if (!match || match[1] === '0000') return null;
  return `${match[1]}-01-01`;
}
