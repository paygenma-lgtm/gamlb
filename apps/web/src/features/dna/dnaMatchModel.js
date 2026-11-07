// Модель страниц ДНК-совпадений: разбиение на страницы, три группы обзора, адрес запроса, пол слова родства.
// Чистые функции без React и без обращения к сети.
export const PAGE_SIZES = [10, 25, 50, 100];

export function pageCount(total, limit) {
  return Math.max(1, Math.ceil(total / limit));
}

// Какие записи показаны: «с 21 по 25 из 25». При пустом списке — нули.
export function pageRange(offset, limit, total) {
  if (!total) return { from: 0, to: 0 };
  return { from: offset + 1, to: Math.min(total, offset + limit) };
}

// Номера для переключателя: первая и последняя страницы всегда, вокруг текущей одна соседняя с каждой стороны.
export function pageWindow(current, pages) {
  const want = new Set([1, pages, current - 1, current, current + 1]);
  if (current <= 2) { want.add(2); want.add(3); }
  if (current >= pages - 1) { want.add(pages - 1); want.add(pages - 2); }
  const numbers = [...want].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  numbers.forEach((n, i) => {
    if (i && n - numbers[i - 1] > 1) {
      // одну пропущенную страницу показываем числом, а не многоточием
      if (n - numbers[i - 1] === 2) out.push(n - 1); else out.push('…');
    }
    out.push(n);
  });
  return out;
}

// Три группы обзора из семи групп сервера: близкие, расширенная семья, дальние. «other» (без ключа родства) — к дальним.
export function overviewGroups(groups) {
  const g = groups || {};
  const n = key => Number(g[key]) || 0;
  return {
    close: n('parents-children') + n('siblings') + n('close'),
    extended: n('cousin1') + n('cousin2'),
    distant: n('distant') + n('other')
  };
}

// Адрес запроса совпадений выбранного набора; пустые и значения по умолчанию в строку не попадают.
export function matchesPath(treeId, profileId, { limit, offset, q, sort, group } = {}) {
  const parts = [];
  if (limit !== undefined) parts.push('limit=' + limit);
  if (offset !== undefined) parts.push('offset=' + offset);
  if (q) parts.push('q=' + encodeURIComponent(q));
  if (sort) parts.push('sort=' + sort);
  if (group && group !== 'all') parts.push('group=' + group);
  return '/trees/' + treeId + '/dna/profiles/' + profileId + '/matches' + (parts.length ? '?' + parts.join('&') : '');
}

const MALE = /^rel-(son|father|brother|grandfather|grandson|nephew|uncle|husband|half-brother-(paternal|maternal)|great-(grandfather|grandson|uncle|nephew)|cousin-(uncle|nephew))$/;
const FEMALE = /^rel-(daughter|mother|sister|grandmother|granddaughter|niece|aunt|wife|half-sister-(paternal|maternal)|great-(grandmother|granddaughter|aunt|niece)|cousin-(aunt|niece))$/;

// Пол слова родства по самому ключу: «сын» — мужской, «дочь» — женский; «родитель», «двоюродный родственник» — не определён.
export function relationGender(key) {
  if (!key) return null;
  const k = String(key);
  if (MALE.test(k)) return 'm';
  if (FEMALE.test(k)) return 'f';
  return null;
}

// Какую строку показать под карточкой своего человека: «Он Ваш сын.», «Она Ваша дочь.» или нейтральное «Родство: …».
// У чужих людей строки нет: их родство по дереву нам недоступно.
export function treeSentenceKey(m) {
  if (!m || !m.in_my_tree) return null;
  if (!m.relation_word_key) return 'dna-tree-sentence-plain';
  const gender = relationGender(m.relation_word_key);
  return gender === 'm' ? 'dna-tree-sentence-m' : gender === 'f' ? 'dna-tree-sentence-f' : 'dna-tree-sentence-n';
}
