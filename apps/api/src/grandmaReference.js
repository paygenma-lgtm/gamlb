// Закрытый справочник GRanDMA: превращение записей GEDCOM в строки таблиц gm_*.
//
// Решение владельца 11.10.2026: весь файл GRanDMA лежит в справочнике, виден
// только администратору, живые тоже загружаются. Правила, раздел 51: значения
// переносятся как лежат в файле, нет значения — null. Модуль только читает и
// раскладывает; в базу пишет скрипт scripts/load-grandma-reference.mjs.
//
// Единственное вычисляемое поле — метка «живой»: она не из файла, а по правилу
// владельца, поэтому лежит в отдельных колонках living_status / living_basis, а
// исходные значения записи не затрагивает.

import fs from 'node:fs';
import { decodeGedcom, dateKey, extractFamily, extractPerson, extractRepo, extractSource, parseTree } from './grandmaGedcom.js';

export const LIVING_AGE_YEARS = 100;

// Рождение человека для поиска и метки: первая запись BIRT с датой, а если
// датированных нет — первая запись. В файле у 148 человек несколько BIRT, у 5
// из них первая без даты, а следующая с датой; все записи остаются в gm_events.
const birthOf = (events) => {
  const births = events.filter((e) => e.type === 'birth');
  return births.find((e) => e.date) ?? births[0];
};

// Живой — нет записи о смерти и моложе 100 лет по году рождения. Запись о
// смерти есть, даже если у неё нет даты. Нет года рождения и смерти — «неизвестно».
export function livingStatusOf({ events, asOfYear }) {
  if (events.some((e) => e.type === 'death')) return { status: 'deceased', basis: 'death_record' };
  const year = birthOf(events) ? dateKey(birthOf(events).date)?.y ?? null : null;
  if (year === null) return { status: 'unknown', basis: 'no_birth_year' };
  return { status: year > asOfYear - LIVING_AGE_YEARS ? 'living' : 'deceased', basis: 'age' };
}

// Номер человека в ссылках файла: «I660559» → «660559» (как в persons.grandma_number).
const gmOf = (pointer) => (pointer === null || pointer === undefined ? null : String(pointer).replace(/^I/, ''));

function eventRow(event) {
  return {
    event_type: event.type,
    tag: event.tag,
    date_original: event.date,
    place: event.place,
    value: event.value
  };
}

function citationRows(scope, sources, eventIndex) {
  return sources.map((s) => ({ scope, sourceRef: s.ref.replace(/^@|@$/g, ''), page: s.page, eventIndex }));
}

export function personRows(p, asOfYear) {
  const birth = birthOf(p.events);
  const death = p.events.find((e) => e.type === 'death');
  const living = livingStatusOf({ events: p.events, asOfYear });
  const notes = [];
  for (const n of p.notes) notes.push({ kind: 'note', body: n.body, eventIndex: null });
  for (const value of p.refn) notes.push({ kind: 'refn', body: value, eventIndex: null });
  if (p.changed) notes.push({ kind: 'chan', body: p.changed, eventIndex: null });
  for (const x of p.extras) notes.push({ kind: x.tag, body: x.value, eventIndex: null });
  p.events.forEach((e, index) => {
    for (const body of e.notes) notes.push({ kind: 'event_note', body, eventIndex: index });
  });
  const citations = [
    ...citationRows('person', p.sources, null),
    ...citationRows('name', p.nameSources, null),
    ...p.notes.flatMap((n) => citationRows('note', n.sources, null)),
    ...p.events.flatMap((e, index) => citationRows('event', e.sources, index))
  ];
  const named = p.nameRaw !== null;
  return {
    person: {
      gm: p.gm,
      given_name: named ? p.given : null,
      surname: named ? p.surname : null,
      name_suffix: named && p.nameSuffix ? p.nameSuffix : null,
      sex: p.sex,
      changed: p.changed,
      birth_date: birth?.date ?? null,
      birth_place: birth?.place ?? null,
      birth_year: birth ? dateKey(birth.date)?.y ?? null : null,
      death_date: death?.date ?? null,
      death_place: death?.place ?? null,
      living_status: living.status,
      living_basis: living.basis
    },
    events: p.events.map(eventRow),
    notes,
    citations
  };
}

export function familyRows(f) {
  return {
    fam: { fam: f.id, husband: gmOf(f.husband), wife: gmOf(f.wife) },
    children: f.children.map((c) => ({ child: gmOf(c.id), adopted: c.adopted })),
    events: f.events.map(eventRow),
    notes: f.events.flatMap((e, index) => e.notes.map((body) => ({ kind: 'event_note', body, eventIndex: index }))),
    citations: [...citationRows('family', f.sources, null), ...f.events.flatMap((e, index) => citationRows('event', e.sources, index))]
  };
}

export function sourceRow(s) {
  return {
    source_id: s.id,
    abbreviation: s.abbreviation,
    title: s.title,
    author: s.author,
    publication: s.publication,
    text_excerpt: s.text,
    note: s.note,
    repo_id: s.repo
  };
}

export const repoRow = (r) => ({ repo_id: r.id, name: r.name });

// Кодировка файла: «CHAR ANSI» в Brother's Keeper — Windows-1252. Другую не
// угадываем (правила, раздел 51): стоп и вопрос владельцу.
function charsetOfHead(buffer) {
  const head = buffer.toString('latin1');
  return (head.match(/^1 CHAR (.+)$/m)?.[1] ?? '').trim().toUpperCase();
}

// Читает файл потоком и отдаёт записи уровня 0 по одной: {tag, pointer, node}.
// Весь файл в память не загружается (файл GRanDMA — сотни мегабайт).
export async function* readBlocks(filePath) {
  const stream = fs.createReadStream(filePath, { highWaterMark: 1 << 20 });
  let carry = Buffer.alloc(0);
  let lines = [];
  let first = true;

  const flush = () => {
    if (!lines.length) return null;
    const buffer = Buffer.concat(lines);
    lines = [];
    const root = parseTree(decodeGedcom(buffer))[0];
    return root ? { tag: root.tag, pointer: root.pointer, node: root } : null;
  };

  function* feed(chunk, last) {
    let data = carry.length ? Buffer.concat([carry, chunk]) : chunk;
    let start = 0;
    for (;;) {
      const nl = data.indexOf(0x0a, start);
      if (nl === -1) break;
      const line = data.subarray(start, nl + 1);
      start = nl + 1;
      if (line[0] === 0x30 && line[1] === 0x20) {
        const block = flush();
        if (block) yield block;
      }
      lines.push(line);
    }
    carry = data.subarray(start);
    if (last && carry.length) {
      lines.push(carry);
      carry = Buffer.alloc(0);
    }
  }

  for await (const chunk of stream) {
    if (first) {
      // Заголовок файла (HEAD) помещается в первый мегабайт.
      const charset = charsetOfHead(chunk.subarray(0, 4096));
      if (charset !== 'ANSI') throw new Error(`Не поддерживается CHAR «${charset || 'нет'}»: умеем только ANSI (Windows-1252). Остановка по правилу 51.`);
      first = false;
    }
    yield* feed(chunk, false);
  }
  yield* feed(Buffer.alloc(0), true);
  const lastBlock = flush();
  if (lastBlock) yield lastBlock;
}

// Разбор записи по её типу; всё остальное (HEAD, SUBM, TRLR) возвращает null.
export function parseBlock(block) {
  if (!block.pointer) return null;
  if (block.tag === 'INDI') return { kind: 'person', data: extractPerson(block.node) };
  if (block.tag === 'FAM') return { kind: 'family', data: extractFamily(block.node) };
  if (block.tag === 'SOUR') return { kind: 'source', data: extractSource(block.node) };
  if (block.tag === 'REPO') return { kind: 'repo', data: extractRepo(block.node) };
  return null;
}
