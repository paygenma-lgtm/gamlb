// Список ДНК-совпадений: группы родства, разбор параметров страницы, отбор страницы и счётчики.
// Чистые функции без базы. Поиск и сортировка по имени идут по уже подставленному имени
// (matched_name после маскирования чужих живых), поэтому настоящее имя через них узнать нельзя.

// Те же семь групп, что у клиента (apps/web/src/features/dna/dnaModel.js); совпадение таблиц проверяет тест.
export const MATCH_GROUPS = ['parents-children', 'siblings', 'close', 'cousin1', 'cousin2', 'distant', 'other'];
export const MATCH_PAGE_MAX = 100;
export const MATCH_OFFSET_MAX = 1000000;
const SORTS = ['cm', 'segments', 'name'];

const GREAT = /^great-(grandfather|grandmother|grandparent|grandson|granddaughter|grandchild|uncle|aunt|uncle-aunt|nephew|niece|nephew-niece)$/;
const COUSIN_RELATIVE = /^cousin-(uncle|aunt|uncle-aunt|nephew|niece|nephew-niece)$/;

// Ключи приходят из двух словарей: rel-* (родство по дереву) и dna-rel-* (оценка по сантиморганам).
export function relationGroupOfKey(key) {
  if (!key) return null;
  const k = String(key);
  if (k.startsWith('rel-')) {
    const n = k.slice(4);
    if (/^(father|mother|parent|son|daughter|child)$/.test(n)) return 'parents-children';
    if (/^(brother|sister|sibling|half-(brother|sister|sibling)-(paternal|maternal))$/.test(n)) return 'siblings';
    if (/^(grandfather|grandmother|grandparent|grandson|granddaughter|grandchild|nephew|niece|nephew-niece|uncle|aunt|uncle-aunt)$/.test(n)) return 'close';
    if (n === 'cousin' || GREAT.test(n) || COUSIN_RELATIVE.test(n) || /^cousin-1-(older|younger)-\d+$/.test(n)) return 'cousin1';
    if (n === 'second-cousin' || /^cousin-2-(older|younger)-\d+$/.test(n)) return 'cousin2';
    if (/^(husband|wife|spouse)$/.test(n)) return 'other';
    return 'distant';
  }
  switch (k) {
    case 'dna-rel-parent-child': return 'parents-children';
    case 'dna-rel-sibling': return 'siblings';
    case 'dna-rel-close': return 'close';
    case 'dna-rel-first-cousin': return 'cousin1';
    case 'dna-rel-second-cousin': return 'cousin2';
    case 'dna-rel-third-cousin':
    case 'dna-rel-distant':
    case 'dna-rel-remote': return 'distant';
    default: return null;
  }
}

// Свой человек описывается деревом, остальные — оценкой по ДНК; родство чужого дерева сюда не попадает.
export function matchGroupOf(m) {
  const key = m.in_my_tree && m.relation_word_key ? m.relation_word_key : m.relationship_key;
  return relationGroupOfKey(key) || 'other';
}

const isNonNegativeInt = text => typeof text === 'string' && /^\d+$/.test(text);

// Параметры строки запроса. Без limit страниц нет: интерфейс дерева и прежние потребители получают всё, как раньше.
export function parseMatchesQuery(query = {}) {
  const bad = { error: 'INVALID_INPUT' };
  const { limit, offset, q, sort, group } = query;
  let lim = null;
  if (limit !== undefined) {
    if (!isNonNegativeInt(limit)) return bad;
    lim = Number(limit);
    if (lim < 1 || lim > MATCH_PAGE_MAX) return bad;
  }
  let off = 0;
  if (offset !== undefined) {
    if (!isNonNegativeInt(offset)) return bad;
    off = Number(offset);
    if (off > MATCH_OFFSET_MAX) return bad;
  }
  if (q !== undefined && (typeof q !== 'string' || q.length > 100)) return bad;
  if (sort !== undefined && !SORTS.includes(sort)) return bad;
  if (group !== undefined && group !== 'all' && !MATCH_GROUPS.includes(group)) return bad;
  const paged = lim !== null;
  return { value: { paged, limit: lim, offset: paged ? off : 0, q: (q || '').trim(), sort: sort || 'cm', group: group || 'all' } };
}

const num = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
// Пустые значения — в конец при убывании.
const byNumberDesc = field => (a, b) => {
  const x = num(a[field]), y = num(b[field]);
  if (x === null && y === null) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  return y - x;
};
// Тот же порядок, что в запросе: при равных значениях позже созданные выше, затем id по убыванию.
const createdAt = m => { const t = m.created_at instanceof Date ? m.created_at.getTime() : Date.parse(String(m.created_at)); return Number.isNaN(t) ? 0 : t; };
const byId = (a, b) => (createdAt(b) - createdAt(a)) || (String(a.id) < String(b.id) ? 1 : String(a.id) > String(b.id) ? -1 : 0);

// items — уже собранные и замаскированные совпадения. Возвращает страницу, число подходящих под поиск и группу (total),
// счётчики групп по всем совпадениям и общее число (all). Порядок устойчивый: равные значения — позже созданные выше, затем по id по убыванию.
export function selectMatches(items, params) {
  const groupOf = new Map(items.map(m => [m, matchGroupOf(m)]));
  const groups = Object.fromEntries(MATCH_GROUPS.map(g => [g, 0]));
  for (const g of groupOf.values()) groups[g]++;
  const needle = params.q.toLowerCase();
  const filtered = items
    .filter(m => !needle || String(m.matched_name || '').toLowerCase().includes(needle))
    .filter(m => params.group === 'all' || groupOf.get(m) === params.group);
  const primary = params.sort === 'name'
    ? (a, b) => String(a.matched_name || '').localeCompare(String(b.matched_name || ''))
    : byNumberDesc(params.sort === 'segments' ? 'shared_segments' : 'shared_cm');
  filtered.sort((a, b) => primary(a, b) || byId(a, b));
  const page = params.paged ? filtered.slice(params.offset, params.offset + params.limit) : filtered;
  return { page, total: filtered.length, all: items.length, groups };
}
