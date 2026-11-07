// Подписи родства до десятого колена. Ключи выдаёт relationKeyFromPath (apps/api/src/treeTools.js):
// прадеды и правнуки, двоюродные деды, n-юродные родственники, «старше или младше на k поколений».
// Подписи собираются здесь, а не перечисляются вручную: глубина ограничена десятью поколениями
// (RELATION_MAX_GENERATIONS), набор ключей конечен, его полноту проверяет тест relation-words-i18n.
const MAX = 10;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const RU_COUSIN = ['', 'Двоюродный', 'Троюродный', 'Четвероюродный', 'Пятиюродный', 'Шестиюродный', 'Семиюродный', 'Восьмиюродный', 'Девятиюродный', 'Десятиюродный'];
const ruGenerations = k => (k === 1 ? 'поколение' : k >= 2 && k <= 4 ? 'поколения' : 'поколений');
const enOrdinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

const FIXED = {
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

// Подпись «n-юродный» и «k поколений» для каждого языка.
const LANG = {
  de: {
    ancestor: n => `Vorfahre, ${n} Generationen zurück`,
    descendant: n => `Nachkomme, ${n} Generationen später`,
    uncleGen: g => `Onkel oder Tante, ${g} Generationen älter`,
    nephewGen: g => `Neffe oder Nichte, ${g} Generationen jünger`,
    cousin: n => `Cousin ${n}. Grades`,
    older: (n, k) => `Cousin ${n}. Grades, ${k} ${k === 1 ? 'Generation' : 'Generationen'} älter`,
    younger: (n, k) => `Cousin ${n}. Grades, ${k} ${k === 1 ? 'Generation' : 'Generationen'} jünger`
  },
  en: {
    ancestor: n => `Ancestor, ${n} generations back`,
    descendant: n => `Descendant, ${n} generations down`,
    uncleGen: g => `Uncle or aunt, ${g} generations older`,
    nephewGen: g => `Nephew or niece, ${g} generations younger`,
    cousin: n => `${enOrdinal(n)} cousin`,
    older: (n, k) => `${enOrdinal(n)} cousin, ${k} ${k === 1 ? 'generation' : 'generations'} older`,
    younger: (n, k) => `${enOrdinal(n)} cousin, ${k} ${k === 1 ? 'generation' : 'generations'} younger`
  },
  ru: {
    ancestor: n => `Предок в ${n}-м колене`,
    descendant: n => `Потомок в ${n}-м колене`,
    uncleGen: g => `Дядя или тётя, старше на ${g} ${ruGenerations(g)}`,
    nephewGen: g => `Племянник или племянница, младше на ${g} ${ruGenerations(g)}`,
    cousin: n => `${RU_COUSIN[n]} родственник`,
    older: (n, k) => `${RU_COUSIN[n]} родственник, старше на ${k} ${ruGenerations(k)}`,
    younger: (n, k) => `${RU_COUSIN[n]} родственник, младше на ${k} ${ruGenerations(k)}`
  }
};

// Все ключи rel-*, которые relationKeyFromPath выдаёт сверх прежних: подпись на выбранном языке.
export function relationWordEntries(lang) {
  const f = LANG[lang];
  if (!f) return {};
  const out = { ...FIXED[lang] };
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
