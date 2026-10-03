/**
 * Дата по частям для формы правки: день, месяц, год — как в форме MyHeritage
 * (этап Б, решение владельца 03.10).
 *
 * В базе дата хранится текстом (`events.date_original`) в том виде, в каком
 * её внесли: «12.05.1939», «05.1939», «1939», из GEDCOM — «25 AUG 1939».
 * Разбор понимает только эти виды; всё остальное («ок. 1912», «между …»)
 * не угадывается — форма показывает такую запись как есть, текстом, чтобы
 * ни одна старая запись не испортилась.
 */

export interface DateParts {
  /** День «01»…«31» или пусто. */
  readonly day: string;
  /** Месяц «01»…«12» или пусто. */
  readonly month: string;
  /** Год из четырёх цифр или пусто. */
  readonly year: string;
}

/** Месяцы GEDCOM: JAN … DEC. */
const GEDCOM_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const pad = (value: string): string => (value.length === 1 ? `0${value}` : value);

/**
 * Разбирает записанную дату. Пустая строка — все части пусты; запись,
 * которую разобрать нельзя, — null.
 */
export function parseDateParts(text: string): DateParts | null {
  const value = text.trim();
  if (!value) return { day: '', month: '', year: '' };

  let match = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (match) return { day: pad(match[1] as string), month: pad(match[2] as string), year: match[3] as string };

  match = value.match(/^(\d{1,2})\.(\d{4})$/);
  if (match) return { day: '', month: pad(match[1] as string), year: match[2] as string };

  match = value.match(/^(\d{4})$/);
  if (match) return { day: '', month: '', year: match[1] as string };

  match = value.toUpperCase().match(/^(?:(\d{1,2})\s+)?([A-Z]{3})\s+(\d{4})$/);
  if (match) {
    const month = GEDCOM_MONTHS.indexOf(match[2] as string);
    if (month >= 0) {
      return { day: match[1] ? pad(match[1]) : '', month: pad(String(month + 1)), year: match[3] as string };
    }
  }
  return null;
}

/**
 * Собирает дату обратно в тот же вид, что хранится в базе: «дд.мм.гггг»,
 * «мм.гггг» или «гггг». Без года — пусто: день и месяц без года датой не
 * считаются.
 */
export function composeDate(parts: DateParts): string {
  const year = parts.year.trim();
  if (!year) return '';
  const month = parts.month.trim();
  const day = parts.day.trim();
  if (month && day) return `${pad(day)}.${pad(month)}.${year}`;
  if (month) return `${pad(month)}.${year}`;
  return year;
}
