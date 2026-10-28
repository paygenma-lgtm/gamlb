// Разбор выгрузки GRanDMA (GEDCOM из Brother's Keeper) для импорта в древо.
//
// Решение владельца 11.10.2026 и правила, раздел 51: значения переносятся
// ровно такими, какие лежат в файле, — ничего не исправляется, не
// «очищается» и не дописывается. Модуль только читает и раскладывает файл;
// в базу он не пишет.
//
// Идентификатор записи в файле — сам номер GRanDMA: «0 @I660559@ INDI».

import { parseDate } from './dateParse.js';

const EVENT_TAGS = {
  BIRT: 'birth',
  DEAT: 'death',
  BAPM: 'baptism',
  BURI: 'burial',
  IMMI: 'immigration',
  EMIG: 'emigration',
  RESI: 'residence',
  ADOP: 'adoption',
  OCCU: 'occupation',
  _MEMR: 'memr',
  _FNRL: 'fnrl'
};

const FAMILY_EVENT_TAGS = { MARR: 'marriage', DIV: 'divorce' };

// Теги первого уровня, которые разбираются отдельно; всё остальное у
// человека сохраняется как запись «тег → значение», а не теряется.
const KNOWN_PERSON_TAGS = new Set(['NAME', 'SEX', 'REFN', 'NOTE', 'SOUR', 'FAMS', 'FAMC', 'CHAN', ...Object.keys(EVENT_TAGS)]);

// Windows-1252 в диапазоне 0x80–0x9F отличается от latin1 (кавычки, тире, евро).
// TextDecoder('windows-1252') в Node читает эти байты как latin1, поэтому
// таблица здесь своя. Пять байтов в Windows-1252 не заняты — остаются как есть.
const CP1252_HIGH = [
  0x20ac, 0x81, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x8d, 0x017d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x9d, 0x017e, 0x0178
];

function decodeWindows1252(buffer) {
  let out = '';
  const chunk = 8192;
  for (let i = 0; i < buffer.length; i += chunk) {
    const part = buffer.subarray(i, i + chunk);
    out += part.toString('latin1').replace(/[\u0080-\u009f]/g, (c) => String.fromCharCode(CP1252_HIGH[c.charCodeAt(0) - 0x80]));
  }
  return out;
}

// Кодировка по заголовку: «CHAR ANSI» в Brother's Keeper — Windows-1252.
export function decodeGedcom(buffer) {
  const head = buffer.subarray(0, 600).toString('latin1');
  const char = (head.match(/^1 CHAR (.+)$/m)?.[1] ?? '').trim().toUpperCase();
  const text = char === 'UTF-8' || char === 'UTF8' ? new TextDecoder('utf-8').decode(buffer) : decodeWindows1252(buffer);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

// Дерево узлов: {level, pointer, tag, value, children}. Строки CONC и CONT
// дописываются к значению родителя: CONC — слитно, CONT — с переводом строки.
export function parseTree(text) {
  const roots = [];
  const stack = [];
  const line = /^(\d+) (?:@([^@]+)@ )?(\S+)(?: (.*))?$/;
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(line);
    if (!m) continue;
    const level = Number(m[1]);
    const node = { level, pointer: m[2] ?? null, tag: m[3], value: m[4] ?? '', children: [] };
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent && (node.tag === 'CONC' || node.tag === 'CONT')) {
      parent.value += (node.tag === 'CONT' ? '\n' : '') + node.value;
      continue;
    }
    if (parent) parent.children.push(node);
    else roots.push(node);
    stack.push(node);
  }
  return roots;
}

const child = (node, tag) => node.children.find((c) => c.tag === tag);
const childs = (node, tag) => node.children.filter((c) => c.tag === tag);
const text = (node, tag) => {
  const found = child(node, tag);
  return found ? found.value.trim() : null;
};

function sourcesOf(node) {
  return childs(node, 'SOUR').map((s) => ({ ref: s.pointer ?? s.value.replace(/@/g, ''), page: text(s, 'PAGE') }));
}

function eventOf(node, type) {
  const value = node.value.trim();
  return {
    type,
    tag: node.tag,
    date: text(node, 'DATE'),
    place: text(node, 'PLAC'),
    value: value && value !== 'Y' ? value : null,
    notes: childs(node, 'NOTE').map((n) => n.value),
    sources: sourcesOf(node)
  };
}

// «Имя /Фамилия/» — как разделяет имя прежний импорт (genealogy.js).
export function splitName(full) {
  const [given, ...rest] = (full || 'Unknown').split('/');
  return { given: given.trim(), surname: (rest[0] || '').trim(), suffix: (rest[1] || '').trim() };
}

export function extractPerson(node) {
  const gm = node.pointer.replace(/^I/, '');
  const nameNode = child(node, 'NAME');
  const name = splitName(nameNode?.value);
  const sexValue = (text(node, 'SEX') || '').charAt(0).toUpperCase();
  const refn = childs(node, 'REFN').map((r) => r.value.trim());
  return {
    id: node.pointer,
    gm,
    given: name.given,
    surname: name.surname,
    nameSuffix: name.suffix,
    // Строка NAME как в файле; null — строки в файле нет (splitName подставил бы «Unknown»).
    nameRaw: nameNode ? nameNode.value : null,
    sex: sexValue === 'M' ? 'male' : sexValue === 'F' ? 'female' : null,
    grandmaNumber: refn.includes(gm) ? gm : null,
    refn: refn.filter((v) => v !== gm),
    changed: text(child(node, 'CHAN') ?? { children: [] }, 'DATE'),
    notes: childs(node, 'NOTE').map((n) => ({ body: n.value, sources: sourcesOf(n) })),
    nameSources: nameNode ? sourcesOf(nameNode) : [],
    sources: sourcesOf(node),
    events: node.children.filter((c) => EVENT_TAGS[c.tag]).map((c) => eventOf(c, EVENT_TAGS[c.tag])),
    extras: node.children
      .filter((c) => !KNOWN_PERSON_TAGS.has(c.tag))
      .map((c) => ({ tag: c.tag.replace(/^_/, '').toLowerCase(), value: c.value })),
    famc: childs(node, 'FAMC').map((c) => c.pointer ?? c.value.replace(/@/g, '')),
    fams: childs(node, 'FAMS').map((c) => c.pointer ?? c.value.replace(/@/g, ''))
  };
}

const ref = (node, tag) => {
  const c = child(node, tag);
  return c ? c.value.replace(/@/g, '').trim() : null;
};

export function extractFamily(node) {
  return {
    id: node.pointer,
    husband: ref(node, 'HUSB'),
    wife: ref(node, 'WIFE'),
    children: childs(node, 'CHIL').map((c) => ({
      id: c.value.replace(/@/g, '').trim(),
      adopted: [text(c, '_FREL'), text(c, '_MREL')].some((v) => v && v.toLowerCase() === 'adopted')
    })),
    events: node.children
      .filter((c) => FAMILY_EVENT_TAGS[c.tag])
      .map((c) => eventOf(c, FAMILY_EVENT_TAGS[c.tag])),
    sources: sourcesOf(node)
  };
}

export function extractSource(node) {
  const known = new Set(['ABBR', 'TITL', 'AUTH', 'PUBL', 'TEXT', 'NOTE', 'REPO']);
  return {
    id: node.pointer,
    abbreviation: text(node, 'ABBR'),
    title: text(node, 'TITL'),
    author: text(node, 'AUTH'),
    publication: text(node, 'PUBL'),
    text: child(node, 'TEXT')?.value ?? null,
    note: child(node, 'NOTE')?.value ?? null,
    repo: ref(node, 'REPO'),
    ignoredTags: node.children.filter((c) => !known.has(c.tag)).map((c) => c.tag)
  };
}

export function extractRepo(node) {
  return { id: node.pointer, name: text(node, 'NAME') };
}

export function parseGrandma(buffer) {
  const roots = parseTree(decodeGedcom(buffer));
  const out = { people: [], families: [], sources: new Map(), repos: new Map() };
  for (const node of roots) {
    if (node.tag === 'INDI' && node.pointer) out.people.push(extractPerson(node));
    else if (node.tag === 'FAM' && node.pointer) out.families.push(extractFamily(node));
    else if (node.tag === 'SOUR' && node.pointer) out.sources.set(node.pointer, extractSource(node));
    else if (node.tag === 'REPO' && node.pointer) out.repos.set(node.pointer, extractRepo(node));
  }
  return out;
}

// ── Даты ─────────────────────────────────────────────────────────────

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

// Разбор даты для СРАВНЕНИЯ записей, не для записи в базу: в базу дата
// уходит строкой как есть. Понимает «13 DEC 1939», «04.09.1992», «1939»;
// «ABT», «BEF», «AFT», «BET … AND …» помечает как приблизительные.
export function dateKey(value) {
  const s = (value ?? '').toString().trim();
  if (!s) return null;
  let m = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/);
  if (m && MONTHS[m[2].toUpperCase()]) return { y: Number(m[3]), m: MONTHS[m[2].toUpperCase()], d: Number(m[1]), approx: false };
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return { y: Number(m[3]), m: Number(m[2]), d: Number(m[1]), approx: false };
  m = s.match(/^([A-Za-z]{3}) (\d{4})$/);
  if (m && MONTHS[m[1].toUpperCase()]) return { y: Number(m[2]), m: MONTHS[m[1].toUpperCase()], d: null, approx: false };
  m = s.match(/^(\d{4})$/);
  if (m) return { y: Number(m[1]), m: null, d: null, approx: false };
  m = s.match(/(\d{4})/);
  return m ? { y: Number(m[1]), m: null, d: null, approx: true } : null;
}

export const isFullDate = (key) => Boolean(key && !key.approx && key.y && key.m && key.d);

export function sameDate(a, b) {
  return Boolean(a && b && !a.approx && !b.approx && a.y === b.y && a.m === b.m && a.d === b.d);
}

// Точность по словам GEDCOM — для поля date_precision формы правки.
export function precisionOf(value) {
  const s = (value ?? '').toString().trim().toUpperCase();
  if (/^(ABT|CAL|EST)\b/.test(s)) return 'approx';
  if (/^BEF\b/.test(s)) return 'before';
  if (/^AFT\b/.test(s)) return 'after';
  return 'exact';
}

// Как у прежнего импорта (genealogy.js, parseDate): первый год → «ГГГГ-01-01»;
// год 0000 даёт null (общий разбор — dateParse.js; '0000-01-01'::date → 22008).
export function dateFrom(value) {
  return parseDate(value);
}

// ── Сравнение событий найденного человека с GRanDMA ──────────────────

// События, которых у человека не больше одного.
export const SINGLE_EVENTS = new Set(['birth', 'death', 'baptism', 'burial']);

const flat = (value) => (value ?? '').toString().trim().replace(/\s+/g, ' ').toLowerCase();

// Одна ли дата записана в древе и в GRanDMA: по разобранной дате либо по
// тексту без учёта регистра («ABT 1804» и «Abt 1804» — одно и то же).
export function sameEventDate(dbEvent, fileEvent) {
  if (!dbEvent.date_original && !fileEvent.date) return true;
  return sameDate(dateKey(dbEvent.date_original), dateKey(fileEvent.date)) || flat(dbEvent.date_original) === flat(fileEvent.date);
}

// Решение владельца 11.10.2026: у найденного человека даты и места событий
// заменяются значениями GRanDMA («с изменением»). Если GRanDMA для поля ничего
// не содержит, прежнее значение остаётся — оно уходит в conflicts, а не
// стирается. Имена и пол не затрагиваются.
//
// Возвращает: add — события, которых нет; updates — что заменить (id события,
// было, стало); conflicts — где значение GRanDMA пусто, а в древе есть.
export function diffEvents(dbEvents, fileEvents) {
  const add = [];
  const updates = [];
  const conflicts = [];
  for (const fileEvent of fileEvents) {
    const sameType = dbEvents.filter((e) => e.event_type === fileEvent.type);
    const place = fileEvent.value ?? fileEvent.place ?? null;
    if (sameType.some((e) => sameEventDate(e, fileEvent) && (e.description ?? null) === place)) continue;
    if (sameType.length === 0 || !SINGLE_EVENTS.has(fileEvent.type)) {
      if (sameType.some((e) => sameEventDate(e, fileEvent) && !place)) continue;
      add.push(fileEvent);
      continue;
    }
    const current = sameType[0];
    const dateSame = sameEventDate(current, fileEvent);
    const after = {};
    if (!dateSame) {
      if (fileEvent.date) after.date = fileEvent.date;
      else conflicts.push({ type: fileEvent.type, inTree: current.date_original ?? null, inGrandma: null });
    }
    if (place && (current.description ?? null) !== place) after.place = place;
    if (after.date !== undefined || after.place !== undefined) {
      updates.push({
        id: current.id,
        type: fileEvent.type,
        before: { date: current.date_original ?? null, place: current.description ?? null },
        after
      });
    }
  }
  return { add, updates, conflicts };
}

// ── Сопоставление с людьми, которые уже есть в древе ─────────────────

export const normName = (value) =>
  (value ?? '').toString().toLowerCase().replace(/[“”"'()]/g, '').replace(/\s+/g, ' ').trim();

export const firstToken = (value) => normName(value).split(' ')[0] ?? '';
