/**
 * Дата на карточке — как у MyHeritage (замечание владельца 10.10.2026 со
 * снимками: «посмотри, как у них расположены даты и в каком формате — сделай
 * как у них, в два ряда»). У образца две строки под именем: «✻ 28 янв 1869»
 * и «⚰ 18 окт 1942» — день без нуля впереди, месяц словом на языке экрана,
 * год; значок рождения и значок смерти перед датой.
 *
 * В базе дата лежит текстом в том виде, в каком её внесли («28.01.1869»,
 * «01.1869», «1869», из GEDCOM — «28 JAN 1869»). Что разбирается, выводится
 * по образцу; что не разбирается («ок. 1912», «BET 1945 AND 1949») — как
 * записано, чтобы ничего не потерять.
 */

// Относительный путь с расширением: тесты импортируют этот файл напрямую,
// без сборки, и псевдоним `@/` им неизвестен.
import { parseDateParts } from '../../../features/edit-person/model/dateParts.ts';

/** Ключи словаря с короткими названиями месяцев: `date.month.1` … `date.month.12`. */
export function monthKey(month: number): string {
  return `date.month.${month}`;
}

/** «28 янв 1869», «янв 1869», «1869» или исходная запись, если её не разобрать. */
export function formatCardDate(text: string | undefined, t: (key: string) => string): string {
  const value = (text ?? '').trim();
  if (!value) return '';
  const parts = parseDateParts(value);
  if (!parts || !parts.year) return value;
  const month = parts.month ? t(monthKey(Number(parts.month))) : '';
  const day = parts.day ? String(Number(parts.day)) : '';
  return [day, month, parts.year].filter(Boolean).join(' ');
}
