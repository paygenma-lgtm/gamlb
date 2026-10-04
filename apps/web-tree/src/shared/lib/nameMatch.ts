/**
 * Совпадение имени с поисковым запросом — по словам, в любом порядке.
 *
 * До 04.10.2026 запрос искался в строке «Имя Фамилия» целиком: «Peter
 * Martens» находился, а «Martens Peter» — нет. Владелец видел живых людей
 * в дереве и «пустой» поиск (замечание 04.10).
 *
 * Правило (решения владельца 04.10), порядок слов, регистр и лишние пробелы
 * не важны:
 * - одно слово — все с таким именем, фамилией или девичьей фамилией:
 *   «Martens» — все Martens, «Peter» — все Peter (но не «Peterson»);
 * - несколько слов — строго: слова запроса — это ровно имена и фамилия
 *   человека (или имена и девичья фамилия). «Peter Martens» находит только
 *   «Peter Martens», а не «Johann Peter Martens»; «Heinrich Peter Martens»
 *   находит «Peter Heinrich Martens». Отчество в поиске не участвует;
 * - последнее слово, пока его допечатывают, ищется по началу: «Peter Mar»
 *   уже находит «Peter Martens», «Pet» — и Peter, и Peterson. Как только
 *   по нему есть совпадения целиком — только они (`filterPeopleByName`).
 *
 * Запрос кириллицей тоже работает: и запрос, и имя сводятся к
 * одному «ключу» латиницей — «Мартенс» → Martens, «Янзен» → Janzen, «Шмидт»
 * → Schmidt (решение владельца 04.10). Ключ грубый и годится только для
 * сравнения: разные написания немецких фамилий (ie/i, ck/k, tz/z) сводятся
 * к одному. Имена, которые по-русски звучат иначе («Иоганн» и «Johann»,
 * «Генрих» и «Heinrich»), так не совпадут — это уже словарь, а не буквы.
 */

/** Буквы кириллицы — латиницей, как их обычно пишут в немецких документах. */
const CYRILLIC: Readonly<Record<string, string>> = {
  а: 'a', б: 'b', в: 'w', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 's',
  и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'ch', ц: 'z', ч: 'tsch', ш: 'sch',
  щ: 'schtsch', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'ju', я: 'ja',
  і: 'i', ї: 'ji', є: 'je', ґ: 'g'
};

/**
 * Ключ слова для сравнения: кириллица — латиницей, без диакритики, затем
 * близкие написания сведены к одному (w/v, j/y/i, ie/i, ck/k, tz/z, ph/f,
 * th/t, x/ks, eu/oi, двойные буквы — одной). «Siemens» и «Сименс» дают «simens», «Dennis»
 * и «Деннис» — «denis», «Viktoria» и «Виктория» — «viktoria».
 */
export function nameKey(word: string): string {
  let key = '';
  for (const ch of word.toLowerCase()) key += CYRILLIC[ch] ?? ch;
  key = key
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
  return key
    .replace(/v/g, 'w')
    .replace(/x/g, 'ks')
    .replace(/eu/g, 'oi')
    .replace(/[jy]/g, 'i')
    .replace(/ie/g, 'i')
    .replace(/ck/g, 'k')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/tz|ts|zz/g, 'z')
    .replace(/c(?!h)/g, 'k')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1');
}

/** Слова строки (по пробелам, дефисам, скобкам и т. п.); пустых нет. */
function wordsOf(text: string): string[] {
  return text.split(/[\s\-–—,.;:()'"«»/]+/u).filter(Boolean);
}

/** Ключи слов запроса; пустой запрос — пустой массив. */
export function queryKeys(query: string): string[] {
  return wordsOf(query).map(nameKey).filter(Boolean);
}

/** Части имени человека, по которым идёт поиск. */
export interface NameParts {
  readonly givenName?: string | null;
  readonly surname?: string | null;
  readonly maidenName?: string | null;
}

/** Ключи слов одной части имени. */
function keysOf(text: string | null | undefined): string[] {
  return text ? wordsOf(text).map(nameKey).filter(Boolean) : [];
}

/**
 * Совпадает ли человек с запросом (`keys` — из `queryKeys`), по правилу из
 * шапки файла. Пустой запрос совпадает со всеми.
 *
 * `lastExact` — последнее слово тоже целиком, а не по началу. Им пользуется
 * `filterPeopleByName`: если слово уже допечатано и кто-то совпал целиком,
 * «Martens Peter» не тянет за собой «Peterson Martens».
 */
export function matchesName(person: NameParts, keys: readonly string[], lastExact = false): boolean {
  if (keys.length === 0) return true;
  const given = keysOf(person.givenName);
  const surnames = [keysOf(person.surname), keysOf(person.maidenName)].filter((words) => words.length > 0);
  const fits = (word: string, key: string) => (lastExact ? word === key : word.startsWith(key));

  if (keys.length === 1) {
    const only = keys[0] as string;
    return [given, ...surnames].some((words) => words.some((word) => fits(word, only)));
  }

  const whole = keys.slice(0, -1);
  const last = keys[keys.length - 1] as string;
  return surnames.some((surname) => {
    const rest = [...given, ...surname];
    if (rest.length !== keys.length) return false;
    for (const key of whole) {
      const at = rest.indexOf(key);
      if (at < 0) return false;
      rest.splice(at, 1);
    }
    return fits(rest[0] ?? '', last);
  });
}

/**
 * Люди, совпавшие с запросом. Сначала последнее слово ищется целиком; если
 * так никто не нашёлся — слово, видимо, ещё печатают, и оно ищется по
 * началу. Пустой запрос — все.
 */
export function filterPeopleByName<T extends NameParts>(people: readonly T[], query: string): readonly T[] {
  const keys = queryKeys(query);
  if (keys.length === 0) return people;
  const exact = people.filter((person) => matchesName(person, keys, true));
  return exact.length > 0 ? exact : people.filter((person) => matchesName(person, keys));
}

/**
 * Где в строке стоят слова запроса — для подсветки в списке найденных.
 * Ищется буквальное совпадение без учёта регистра; запрос кириллицей по
 * латинскому имени подсветки не даёт (человек найден, но буквы другие).
 * Отрезки отсортированы и не пересекаются.
 */
export function matchRanges(text: string, query: string): Array<readonly [number, number]> {
  const lower = text.toLowerCase();
  const ranges: Array<[number, number]> = [];
  for (const word of wordsOf(query.toLowerCase())) {
    const start = lower.indexOf(word);
    if (start >= 0) ranges.push([start, start + word.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}
