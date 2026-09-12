function clean(value = '') { return value.replace(/^@[^@]+@ /, '').trim(); }
function parseDate(value = '') { const match = value.match(/(\d{4})/); return match ? `${match[1]}-01-01` : null; }

export function parseGedcom(input) {
  const lines = input.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  const people = []; const families = []; let current; let lastTag;
  for (const line of lines) {
    const match = line.match(/^(\d+)\s+(@[^@]+@\s+)?([A-Z0-9_]+)(?:\s+(.*))?$/);
    if (!match) continue;
    const [, level, pointer, tag, raw] = match; const value = (raw || '').trim();
    if (level === '0' && pointer && tag === 'INDI') { current = { gedcomId: pointer.replaceAll('@','').trim(), name: '', events: [] }; people.push(current); lastTag = null; continue; }
    if (level === '0' && pointer && tag === 'FAM') { current = { gedcomId: pointer.replaceAll('@','').trim(), husband: null, wife: null, children: [], events: [] }; families.push(current); lastTag = null; continue; }
    if (tag === 'NAME' && current?.name !== undefined) current.name = clean(value);
    else if ((tag === 'BIRT' || tag === 'DEAT' || tag === 'MARR') && current?.events) { current.events.push({ type: tag === 'BIRT' ? 'birth' : tag === 'DEAT' ? 'death' : 'marriage', date: null, place: null }); lastTag = tag; }
    else if (tag === 'DATE' && current?.events?.length) current.events.at(-1).date = value;
    else if (tag === 'PLAC' && current?.events?.length) current.events.at(-1).place = value;
    else if (tag === 'HUSB' && current?.husband !== undefined) current.husband = value.replaceAll('@','');
    else if (tag === 'WIFE' && current?.wife !== undefined) current.wife = value.replaceAll('@','');
    else if (tag === 'CHIL' && current?.children) current.children.push(value.replaceAll('@',''));
    else if (tag === 'CONT' && lastTag === 'NAME' && current?.name !== undefined) current.name += ` ${value}`;
  }
  return { people, families };
}

// Экспорт строится из семейной модели: муж и жена — партнёры семьи, дети —
// её члены с ролью child. Прежняя версия писала каждую строку relationships
// как семью с мужем и женой, из-за чего родительская связь превращалась
// в брак, а брат — в супруга.
export function exportGedcom({ people, families }) {
  const lines = ['0 HEAD', '1 GEDC', '2 VERS 7.0', '1 CHAR UTF-8'];
  for (const person of people) {
    lines.push(`0 @${person.id}@ INDI`, `1 NAME ${person.given_name || ''} /${person.surname || ''}/`);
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
