function clean(value = '') { return value.replace(/^@[^@]+@ /, '').trim(); }

// \u0421\u043E\u0431\u044B\u0442\u0438\u044F, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u0438\u043C\u043F\u043E\u0440\u0442 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0438\u0442 \u0432 \u0431\u0430\u0437\u0443. \u0414\u0430\u0442\u044B \u0438 \u043C\u0435\u0441\u0442\u0430 \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0445 (\u0437\u0430\u0445\u043E\u0440\u043E\u043D\u0435\u043D\u0438\u0435,
// \u043C\u0435\u0441\u0442\u043E \u0436\u0438\u0442\u0435\u043B\u044C\u0441\u0442\u0432\u0430, \u043F\u0435\u0440\u0435\u0441\u0435\u043B\u0435\u043D\u0438\u0435\u2026) \u043D\u0435 \u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F \u2014 \u0438 \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0435 \u0437\u0430\u0442\u0438\u0440\u0430\u044E\u0442 \u044D\u0442\u0438:
// \u043F\u0440\u0435\u0436\u0434\u0435 DATE \u0438 PLAC \u043B\u044E\u0431\u043E\u0433\u043E \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u043B\u043E\u0436\u0438\u043B\u0438\u0441\u044C \u0432 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0435 \u0438\u0437 BIRT/DEAT/MARR, \u0438
// \u0437\u0430\u0445\u043E\u0440\u043E\u043D\u0435\u043D\u0438\u0435 \u043F\u043E\u0434\u043C\u0435\u043D\u044F\u043B\u043E \u043C\u0435\u0441\u0442\u043E \u0441\u043C\u0435\u0440\u0442\u0438 (251 \u0447\u0435\u043B\u043E\u0432\u0435\u043A \u0432 \u0444\u0430\u0439\u043B\u0435 \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0430, 09.10).
const EVENT_TYPES = { BIRT: 'birth', DEAT: 'death', MARR: 'marriage' };
const SEXES = { M: 'male', F: 'female' };

export function parseGedcom(input) {
  const lines = input.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  const people = []; const families = []; let current; let lastTag;
  // \u0421\u043E\u0431\u044B\u0442\u0438\u0435, \u043A \u043A\u043E\u0442\u043E\u0440\u043E\u043C\u0443 \u043E\u0442\u043D\u043E\u0441\u044F\u0442\u0441\u044F \u0441\u0442\u0440\u043E\u043A\u0438 \u0443\u0440\u043E\u0432\u043D\u044F 2: \u0442\u043E\u043B\u044C\u043A\u043E \u0447\u0442\u043E \u043E\u0442\u043A\u0440\u044B\u0442\u043E\u0435
  // BIRT/DEAT/MARR. \u041B\u044E\u0431\u0430\u044F \u0434\u0440\u0443\u0433\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430 \u0443\u0440\u043E\u0432\u043D\u044F 1 \u0435\u0433\u043E \u0437\u0430\u043A\u0440\u044B\u0432\u0430\u0435\u0442.
  let openEvent = null;
  for (const line of lines) {
    const match = line.match(/^(\d+)\s+(@[^@]+@\s+)?([A-Z0-9_]+)(?:\s+(.*))?$/);
    if (!match) continue;
    const [, level, pointer, tag, raw] = match; const value = (raw || '').trim();
    if (level === '0' && pointer && tag === 'INDI') { current = { gedcomId: pointer.replaceAll('@','').trim(), name: '', sex: null, events: [] }; people.push(current); lastTag = null; openEvent = null; continue; }
    if (level === '0' && pointer && tag === 'FAM') { current = { gedcomId: pointer.replaceAll('@','').trim(), husband: null, wife: null, children: [], events: [] }; families.push(current); lastTag = null; openEvent = null; continue; }
    if (level === '0') { current = undefined; openEvent = null; continue; }
    if (level === '1') openEvent = null;
    if (tag === 'NAME' && current?.name !== undefined) current.name = clean(value);
    else if (level === '1' && tag === 'SEX' && current?.sex !== undefined) current.sex = SEXES[value.charAt(0).toUpperCase()] ?? null;
    else if (level === '1' && EVENT_TYPES[tag] && current?.events) { openEvent = { type: EVENT_TYPES[tag], date: null, place: null }; current.events.push(openEvent); lastTag = tag; }
    else if (level === '2' && tag === 'DATE' && openEvent) openEvent.date = value;
    else if (level === '2' && tag === 'PLAC' && openEvent) openEvent.place = value;
    else if (tag === 'HUSB' && current?.husband !== undefined) current.husband = value.replaceAll('@','');
    else if (tag === 'WIFE' && current?.wife !== undefined) current.wife = value.replaceAll('@','');
    else if (tag === 'CHIL' && current?.children) current.children.push(value.replaceAll('@',''));
    else if (tag === 'CONT' && lastTag === 'NAME' && current?.name !== undefined) current.name += ` ${value}`;
  }
  for (const record of [...people, ...families]) record.events = dedupeEvents(record.events);
  return { people, families };
}

// Выгрузка «Древа Жизни» 6 повторяет одно и то же событие рождения или смерти до
// 8 раз подряд (одинаковые дата и место). Точные повторы — тот же тип, дата и место,
// без учёта регистра и лишних пробелов — склеиваются, остаётся первое. События с
// другой датой или другим местом остаются: расхождение между источниками не теряется.
function dedupeEvents(events) {
  const normalize = (text) => (text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const seen = new Set();
  return events.filter((event) => {
    const key = `${event.type}|${normalize(event.date)}|${normalize(event.place)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Экспорт строится из семейной модели: муж и жена — партнёры семьи, дети —
// её члены с ролью child. Прежняя версия писала каждую строку relationships
// как семью с мужем и женой, из-за чего родительская связь превращалась
// в брак, а брат — в супруга.
export function exportGedcom({ people, families }) {
  const lines = ['0 HEAD', '1 GEDC', '2 VERS 7.0', '1 CHAR UTF-8'];
  for (const person of people) {
    lines.push(`0 @${person.id}@ INDI`, `1 NAME ${person.given_name || ''} /${person.surname || ''}/`);
    if (person.sex === 'male') lines.push('1 SEX M');
    else if (person.sex === 'female') lines.push('1 SEX F');
    if (person.birth_date || person.birth_place) { lines.push('1 BIRT'); if (person.birth_date) lines.push(`2 DATE ${person.birth_date}`); if (person.birth_place) lines.push(`2 PLAC ${person.birth_place}`); }
    if (person.death_date || person.death_place) { lines.push('1 DEAT'); if (person.death_date) lines.push(`2 DATE ${person.death_date}`); if (person.death_place) lines.push(`2 PLAC ${person.death_place}`); }
  }
  for (const family of families || []) {
    lines.push(`0 @${family.id}@ FAM`);
    const partners = family.partners || [];
    if (partners[0]) lines.push(`1 HUSB @${partners[0]}@`);
    if (partners[1]) lines.push(`1 WIFE @${partners[1]}@`);
    for (const child of family.children || []) lines.push(`1 CHIL @${child}@`);
    if (family.marriage_date || family.marriage_place) {
      lines.push('1 MARR');
      if (family.marriage_date) lines.push(`2 DATE ${family.marriage_date}`);
      if (family.marriage_place) lines.push(`2 PLAC ${family.marriage_place}`);
    }
  }
  lines.push('0 TRLR'); return `${lines.join('\r\n')}\r\n`;
}
