/**
 * Слова родства на трёх языках для экрана «Отношения».
 *
 * Ключи выдаёт `relationKeyFromPath` (`relationPath.ts`). Подписи — копия слов
 * кабинета: базовые — из `apps/web/src/i18n.jsx` (rel-father … rel-sisters-husband),
 * остальные — из генератора `apps/web/src/relationWords.js` (до десятого колена).
 * Папка `apps/web` в сборку экрана древа не попадает, поэтому слова лежат здесь;
 * совпадение копий проверяет тест `apps/api/tests/tree-relationships-parity.test.mjs`.
 *
 * Модуль без React: его импортирует тест на node.
 */

type WordLang = 'de' | 'en' | 'ru';
export type WordTable = Readonly<Record<string, string>>;

const MAX = 10;
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const RU_COUSIN = ['', 'Двоюродный', 'Троюродный', 'Четвероюродный', 'Пятиюродный', 'Шестиюродный', 'Семиюродный', 'Восьмиюродный', 'Девятиюродный', 'Десятиюродный'];
const ruGenerations = (k: number): string => (k === 1 ? 'поколение' : k >= 2 && k <= 4 ? 'поколения' : 'поколений');
const enOrdinal = (n: number): string =>
  n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

const BASE: Record<WordLang, WordTable> = {
  de: {
    'rel-father': 'Vater', 'rel-mother': 'Mutter', 'rel-parent': 'Elternteil',
    'rel-son': 'Sohn', 'rel-daughter': 'Tochter', 'rel-child': 'Kind',
    'rel-brother': 'Bruder', 'rel-sister': 'Schwester', 'rel-sibling': 'Geschwister',
    'rel-husband': 'Ehemann', 'rel-wife': 'Ehefrau', 'rel-spouse': 'Ehepartner',
    'rel-grandfather': 'Großvater', 'rel-grandmother': 'Großmutter', 'rel-grandparent': 'Großelternteil',
    'rel-grandson': 'Enkel', 'rel-granddaughter': 'Enkelin', 'rel-grandchild': 'Enkelkind',
    'rel-nephew': 'Neffe', 'rel-niece': 'Nichte', 'rel-nephew-niece': 'Neffe/Nichte',
    'rel-uncle': 'Onkel', 'rel-aunt': 'Tante', 'rel-uncle-aunt': 'Onkel/Tante',
    'rel-cousin': 'Cousin ersten Grades', 'rel-second-cousin': 'Cousin zweiten Grades',
    'rel-ancestor': 'Vorfahre', 'rel-descendant': 'Nachkomme', 'rel-relative': 'Verwandt',
    'rel-son-in-law': 'Schwiegersohn', 'rel-daughter-in-law': 'Schwiegertochter', 'rel-wifes-father': 'Schwiegervater',
    'rel-wifes-mother': 'Schwiegermutter', 'rel-husbands-father': 'Schwiegervater', 'rel-husbands-mother': 'Schwiegermutter',
    'rel-wifes-brother': 'Schwager', 'rel-wifes-sister': 'Schwägerin', 'rel-husbands-brother': 'Schwager',
    'rel-husbands-sister': 'Schwägerin', 'rel-brothers-wife': 'Schwägerin', 'rel-sisters-husband': 'Schwager'
  },
  en: {
    'rel-father': 'Father', 'rel-mother': 'Mother', 'rel-parent': 'Parent',
    'rel-son': 'Son', 'rel-daughter': 'Daughter', 'rel-child': 'Child',
    'rel-brother': 'Brother', 'rel-sister': 'Sister', 'rel-sibling': 'Sibling',
    'rel-husband': 'Husband', 'rel-wife': 'Wife', 'rel-spouse': 'Spouse',
    'rel-grandfather': 'Grandfather', 'rel-grandmother': 'Grandmother', 'rel-grandparent': 'Grandparent',
    'rel-grandson': 'Grandson', 'rel-granddaughter': 'Granddaughter', 'rel-grandchild': 'Grandchild',
    'rel-nephew': 'Nephew', 'rel-niece': 'Niece', 'rel-nephew-niece': 'Nephew/niece',
    'rel-uncle': 'Uncle', 'rel-aunt': 'Aunt', 'rel-uncle-aunt': 'Uncle/aunt',
    'rel-cousin': 'First cousin', 'rel-second-cousin': 'Second cousin',
    'rel-ancestor': 'Ancestor', 'rel-descendant': 'Descendant', 'rel-relative': 'Relative',
    'rel-son-in-law': 'Son-in-law', 'rel-daughter-in-law': 'Daughter-in-law', 'rel-wifes-father': 'Father-in-law',
    'rel-wifes-mother': 'Mother-in-law', 'rel-husbands-father': 'Father-in-law', 'rel-husbands-mother': 'Mother-in-law',
    'rel-wifes-brother': 'Brother-in-law', 'rel-wifes-sister': 'Sister-in-law', 'rel-husbands-brother': 'Brother-in-law',
    'rel-husbands-sister': 'Sister-in-law', 'rel-brothers-wife': 'Sister-in-law', 'rel-sisters-husband': 'Brother-in-law'
  },
  ru: {
    'rel-father': 'Отец', 'rel-mother': 'Мать', 'rel-parent': 'Родитель',
    'rel-son': 'Сын', 'rel-daughter': 'Дочь', 'rel-child': 'Ребёнок',
    'rel-brother': 'Брат', 'rel-sister': 'Сестра', 'rel-sibling': 'Брат или сестра',
    'rel-husband': 'Муж', 'rel-wife': 'Жена', 'rel-spouse': 'Супруг',
    'rel-grandfather': 'Дед', 'rel-grandmother': 'Бабушка', 'rel-grandparent': 'Дед или бабушка',
    'rel-grandson': 'Внук', 'rel-granddaughter': 'Внучка', 'rel-grandchild': 'Внук или внучка',
    'rel-nephew': 'Племянник', 'rel-niece': 'Племянница', 'rel-nephew-niece': 'Племянник или племянница',
    'rel-uncle': 'Дядя', 'rel-aunt': 'Тётя', 'rel-uncle-aunt': 'Дядя или тётя',
    'rel-cousin': 'Двоюродный родственник', 'rel-second-cousin': 'Троюродный родственник',
    'rel-ancestor': 'Предок', 'rel-descendant': 'Потомок', 'rel-relative': 'Родственник',
    'rel-son-in-law': 'Зять', 'rel-daughter-in-law': 'Сноха', 'rel-wifes-father': 'Тесть',
    'rel-wifes-mother': 'Тёща', 'rel-husbands-father': 'Свёкор', 'rel-husbands-mother': 'Свекровь',
    'rel-wifes-brother': 'Шурин', 'rel-wifes-sister': 'Свояченица', 'rel-husbands-brother': 'Деверь',
    'rel-husbands-sister': 'Золовка', 'rel-brothers-wife': 'Невестка', 'rel-sisters-husband': 'Зять'
  }
};

const FIXED: Record<WordLang, WordTable> = {
  de: {
    'rel-great-grandfather': 'Urgroßvater', 'rel-great-grandmother': 'Urgroßmutter', 'rel-great-grandparent': 'Urgroßelternteil',
    'rel-great-grandson': 'Urenkel', 'rel-great-granddaughter': 'Urenkelin', 'rel-great-grandchild': 'Urenkelkind',
    'rel-great-uncle': 'Großonkel', 'rel-great-aunt': 'Großtante', 'rel-great-uncle-aunt': 'Großonkel/Großtante',
    'rel-great-nephew': 'Großneffe', 'rel-great-niece': 'Großnichte', 'rel-great-nephew-niece': 'Großneffe/Großnichte',
    'rel-cousin-uncle': 'Cousin ersten Grades eines Elternteils', 'rel-cousin-aunt': 'Cousin ersten Grades eines Elternteils',
    'rel-cousin-uncle-aunt': 'Cousin ersten Grades eines Elternteils',
    'rel-cousin-nephew': 'Kind eines Cousins ersten Grades', 'rel-cousin-niece': 'Kind eines Cousins ersten Grades',
    'rel-cousin-nephew-niece': 'Kind eines Cousins ersten Grades',
    'rel-half-brother-paternal': 'Halbbruder', 'rel-half-sister-paternal': 'Halbschwester', 'rel-half-sibling-paternal': 'Halbgeschwister',
    'rel-half-brother-maternal': 'Halbbruder', 'rel-half-sister-maternal': 'Halbschwester', 'rel-half-sibling-maternal': 'Halbgeschwister'
  },
  en: {
    'rel-great-grandfather': 'Great-grandfather', 'rel-great-grandmother': 'Great-grandmother', 'rel-great-grandparent': 'Great-grandparent',
    'rel-great-grandson': 'Great-grandson', 'rel-great-granddaughter': 'Great-granddaughter', 'rel-great-grandchild': 'Great-grandchild',
    'rel-great-uncle': 'Great-uncle', 'rel-great-aunt': 'Great-aunt', 'rel-great-uncle-aunt': 'Great-uncle/aunt',
    'rel-great-nephew': 'Great-nephew', 'rel-great-niece': 'Great-niece', 'rel-great-nephew-niece': 'Great-nephew/niece',
    'rel-cousin-uncle': "Parent's first cousin", 'rel-cousin-aunt': "Parent's first cousin", 'rel-cousin-uncle-aunt': "Parent's first cousin",
    'rel-cousin-nephew': "First cousin's child", 'rel-cousin-niece': "First cousin's child", 'rel-cousin-nephew-niece': "First cousin's child",
    'rel-half-brother-paternal': 'Half-brother', 'rel-half-sister-paternal': 'Half-sister', 'rel-half-sibling-paternal': 'Half-sibling',
    'rel-half-brother-maternal': 'Half-brother', 'rel-half-sister-maternal': 'Half-sister', 'rel-half-sibling-maternal': 'Half-sibling'
  },
  ru: {
    'rel-great-grandfather': 'Прадед', 'rel-great-grandmother': 'Прабабушка', 'rel-great-grandparent': 'Прадед или прабабушка',
    'rel-great-grandson': 'Правнук', 'rel-great-granddaughter': 'Правнучка', 'rel-great-grandchild': 'Правнук или правнучка',
    'rel-great-uncle': 'Двоюродный дед', 'rel-great-aunt': 'Двоюродная бабушка', 'rel-great-uncle-aunt': 'Двоюродный дед или бабушка',
    'rel-great-nephew': 'Внучатый племянник', 'rel-great-niece': 'Внучатая племянница', 'rel-great-nephew-niece': 'Внучатый племянник или племянница',
    'rel-cousin-uncle': 'Двоюродный дядя', 'rel-cousin-aunt': 'Двоюродная тётя', 'rel-cousin-uncle-aunt': 'Двоюродный дядя или тётя',
    'rel-cousin-nephew': 'Двоюродный племянник', 'rel-cousin-niece': 'Двоюродная племянница', 'rel-cousin-nephew-niece': 'Двоюродный племянник или племянница',
    'rel-half-brother-paternal': 'Единокровный брат', 'rel-half-sister-paternal': 'Единокровная сестра', 'rel-half-sibling-paternal': 'Единокровный брат или сестра',
    'rel-half-brother-maternal': 'Единоутробный брат', 'rel-half-sister-maternal': 'Единоутробная сестра', 'rel-half-sibling-maternal': 'Единоутробный брат или сестра'
  }
};

interface GenerationForms {
  ancestor: (n: number) => string;
  descendant: (n: number) => string;
  uncleGen: (g: number) => string;
  nephewGen: (g: number) => string;
  cousin: (n: number) => string;
  older: (n: number, k: number) => string;
  younger: (n: number, k: number) => string;
}

const FORMS: Record<WordLang, GenerationForms> = {
  de: {
    ancestor: (n) => `Vorfahre, ${n} Generationen zurück`,
    descendant: (n) => `Nachkomme, ${n} Generationen später`,
    uncleGen: (g) => `Onkel oder Tante, ${g} Generationen älter`,
    nephewGen: (g) => `Neffe oder Nichte, ${g} Generationen jünger`,
    cousin: (n) => `Cousin ${n}. Grades`,
    older: (n, k) => `Cousin ${n}. Grades, ${k} ${k === 1 ? 'Generation' : 'Generationen'} älter`,
    younger: (n, k) => `Cousin ${n}. Grades, ${k} ${k === 1 ? 'Generation' : 'Generationen'} jünger`
  },
  en: {
    ancestor: (n) => `Ancestor, ${n} generations back`,
    descendant: (n) => `Descendant, ${n} generations down`,
    uncleGen: (g) => `Uncle or aunt, ${g} generations older`,
    nephewGen: (g) => `Nephew or niece, ${g} generations younger`,
    cousin: (n) => `${enOrdinal(n)} cousin`,
    older: (n, k) => `${enOrdinal(n)} cousin, ${k} ${k === 1 ? 'generation' : 'generations'} older`,
    younger: (n, k) => `${enOrdinal(n)} cousin, ${k} ${k === 1 ? 'generation' : 'generations'} younger`
  },
  ru: {
    ancestor: (n) => `Предок в ${n}-м колене`,
    descendant: (n) => `Потомок в ${n}-м колене`,
    uncleGen: (g) => `Дядя или тётя, старше на ${g} ${ruGenerations(g)}`,
    nephewGen: (g) => `Племянник или племянница, младше на ${g} ${ruGenerations(g)}`,
    cousin: (n) => `${RU_COUSIN[n] ?? ''} родственник`,
    older: (n, k) => `${RU_COUSIN[n] ?? ''} родственник, старше на ${k} ${ruGenerations(k)}`,
    younger: (n, k) => `${RU_COUSIN[n] ?? ''} родственник, младше на ${k} ${ruGenerations(k)}`
  }
};

/** Все слова родства языка: базовые, фиксированные и собранные до десятого колена. */
export function relationWordTable(lang: WordLang): WordTable {
  const f = FORMS[lang];
  const out: Record<string, string> = { ...BASE[lang], ...FIXED[lang] };
  for (const n of range(4, MAX)) out['rel-ancestor-' + n] = f.ancestor(n);
  for (const n of range(4, MAX)) out['rel-descendant-' + n] = f.descendant(n);
  for (const g of range(3, MAX - 1)) out['rel-uncle-gen-' + g] = f.uncleGen(g);
  for (const g of range(3, MAX - 1)) out['rel-nephew-gen-' + g] = f.nephewGen(g);
  for (const n of range(3, MAX - 1)) out['rel-cousin-' + n] = f.cousin(n);
  for (const n of range(1, MAX - 1)) {
    for (const k of range(1, MAX - 1 - n)) {
      if (n === 1 && k === 1) continue;
      out[`rel-cousin-${n}-older-${k}`] = f.older(n, k);
      out[`rel-cousin-${n}-younger-${k}`] = f.younger(n, k);
    }
  }
  return out;
}

/**
 * Подпись между колонками схемы: как приходятся друг другу два человека на одной
 * строке («Двоюродные родственники»). `degree` — степень двоюродности: 1 для
 * двоюродных, 2 для троюродных и т. д. Отдельно от `relationWordTable`: это
 * множественное число, в кабинете и генераторе такого слова нет.
 */
export function peersWord(lang: string, degree: number): string {
  const n = Math.max(1, Math.min(Math.floor(degree), MAX - 1));
  if (lang === 'ru') return `${(RU_COUSIN[n] ?? '').replace(/ый$/, 'ые')} родственники`;
  if (lang === 'en') return n === 1 ? 'First cousins' : n === 2 ? 'Second cousins' : `${enOrdinal(n)} cousins`;
  return n === 1 ? 'Cousins ersten Grades' : n === 2 ? 'Cousins zweiten Grades' : `Cousins ${n}. Grades`;
}

/**
 * Слово для родства по браку, когда точного слова нет: «Родственник по браку: 14 шагов».
 * `steps` — число шагов найденного пути. Отдельно от `relationWordTable`, как `peersWord`.
 */
export function marriageWord(lang: string, steps: number): string {
  const n = Math.max(1, Math.floor(steps));
  if (lang === 'ru') {
    const noun = n % 10 === 1 && n % 100 !== 11 ? 'шаг' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'шага' : 'шагов';
    return `Родственник по браку: ${n} ${noun}`;
  }
  if (lang === 'en') return `Relative by marriage: ${n} ${n === 1 ? 'step' : 'steps'}`;
  return `Angeheirateter Verwandter: ${n} ${n === 1 ? 'Schritt' : 'Schritte'}`;
}

/**
 * Подстановка в строку-шаблон за один проход: `{a}`, `{b}`, `{word}`. Значения —
 * чужие имена: `String.replace` со строкой-заменой понимает `$&` и `$'`, а
 * последовательные замены подставляли бы `{b}` из имени первого человека.
 */
export function fillTemplate(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? (values[name] as string) : whole));
}

const TABLES = new Map<string, WordTable>();

/** Слово по ключу; нет ключа — «Родственник» на этом языке. Неизвестный язык — немецкий. */
export function relationWord(lang: string, key: string): string {
  const code: WordLang = lang === 'en' || lang === 'ru' ? lang : 'de';
  let table = TABLES.get(code);
  if (!table) {
    table = relationWordTable(code);
    TABLES.set(code, table);
  }
  return table[key] ?? table['rel-relative'] ?? key;
}

/**
 * Слово в середине фразы: по-русски и по-английски с маленькой буквы,
 * по-немецки существительное остаётся с большой.
 */
export function relationWordInline(lang: string, key: string): string {
  const word = relationWord(lang, key);
  return lang === 'ru' || lang === 'en' ? word.charAt(0).toLowerCase() + word.slice(1) : word;
}
