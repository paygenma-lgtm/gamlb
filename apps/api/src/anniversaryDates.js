// Расчёт ближайших дней рождения, годовщин свадьбы и годовщин смерти для
// маршрута GET /trees/:treeId/anniversaries (home.js). Чистые функции без базы:
// строки из запросов приходят готовыми, поэтому правила приватности и расчёт
// лет проверяются тестами без БД.

export const ANNIVERSARY_LIMIT = 200;

// Сколько дней в месяце: 29 февраля допускаем всегда (год берём високосный).
function daysInMonth(month) {
  return new Date(Date.UTC(2000, month, 0)).getUTCDate();
}

// Из даты в свободной форме берём год, месяц и день. Невозможные даты
// (месяц 0, 31 апреля) не принимаются: Date.UTC молча перенёс бы их на другой день.
export function monthDay(value) {
  const str = String(value || '');
  let year;
  let month;
  let day;
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    year = Number(m[1]); month = Number(m[2]); day = Number(m[3]);
  } else {
    m = str.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
    if (!m) return null;
    year = Number(m[3]); month = Number(m[2]); day = Number(m[1]);
  }
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(month)) return null;
  return { year, month, day };
}

// Ближайшее повторение даты, считая от сегодня: дни до неё и сама дата строкой.
// 29 февраля в невисокосный год приходится на 1 марта (как и раньше).
export function nextOccurrence(month, day, today) {
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  let next = Date.UTC(today.getFullYear(), month - 1, day);
  if (next < start) next = Date.UTC(today.getFullYear() + 1, month - 1, day);
  return {
    inDays: Math.round((next - start) / 86400000),
    nextDate: new Date(next).toISOString().slice(0, 10)
  };
}

// Окно «два месяца» (слово владельца 08.11.2026): с 1-го числа текущего месяца по последний день
// следующего, включительно; прошедшие дни текущего месяца остаются. Вхождение даты ищется в годах
// окна (при переходе через Новый год — в обоих). 29 февраля в невисокосный год — 1 марта, как в
// nextOccurrence. Дни до даты у прошедших дней отрицательные.
function twoMonthWindow(today) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const start = Date.UTC(year, month, 1);
  const end = Date.UTC(year, month + 2, 0);
  const todayUtc = Date.UTC(year, month, today.getDate());
  return { start, end, todayUtc, years: [year, new Date(end).getUTCFullYear()] };
}

function windowOccurrence(month, day, window) {
  for (const year of new Set(window.years)) {
    const t = Date.UTC(year, month - 1, day);
    if (t >= window.start && t <= window.end) {
      return {
        inDays: Math.round((t - window.todayUtc) / 86400000),
        nextDate: new Date(t).toISOString().slice(0, 10)
      };
    }
  }
  return null;
}

const fullName = (given, surname) => [given, surname].filter(Boolean).join(' ');

/**
 * people: id, given_name, surname, birth_date, death_date, avatar_document_id, open_to_all
 *   (open_to_all — человек умер и не скрыт, правило privacy.js);
 * marriages: id, marriage_date, a_id/a_given/a_surname/a_avatar, b_id/..., both_open.
 * Владельцу — всё; не владельцу — только годовщины смерти открытых умерших и
 * свадьбы, где оба открыты; фото не владельцу не отдаётся никогда.
 */
export function buildAnniversaries({ people, marriages, isOwner, within, today, withTotal = false, months = 0 }) {
  const items = [];
  // months = 2: окно «текущий месяц целиком + следующий», список не обрезается; иначе — ближайшие within дней.
  const window = months === 2 ? twoMonthWindow(today) : null;

  function add(base, dateValue, eventYear, month, day, people) {
    const occurrence = window ? windowOccurrence(month, day, window) : nextOccurrence(month, day, today);
    if (!occurrence) return;
    const { inDays, nextDate } = occurrence;
    if (!window && inDays > within) return;
    const turns = Number(nextDate.slice(0, 4)) - eventYear;
    // Годовщина «0-я» (событие в этом же году или в будущем) не показывается.
    if (turns < 1) return;
    items.push({ ...base, date: dateValue, turns, inDays, nextDate, people });
  }

  for (const p of people) {
    const name = fullName(p.given_name, p.surname);
    const avatar = isOwner ? (p.avatar_document_id || null) : null;
    if (p.death_date) {
      // Умерший: день рождения не показываем, вместо него годовщина смерти.
      if (!isOwner && !p.open_to_all) continue;
      const md = monthDay(p.death_date);
      if (!md) continue;
      add({ type: 'death', personId: p.id, name }, p.death_date, md.year, md.month, md.day,
        [{ id: p.id, name, avatarDocumentId: avatar }]);
      continue;
    }
    // Дни рождения живых — только владельцу (решение владельца 02.10).
    if (!isOwner) continue;
    const md = monthDay(p.birth_date);
    if (!md) continue;
    add({ type: 'birthday', personId: p.id, name }, p.birth_date, md.year, md.month, md.day,
      [{ id: p.id, name, avatarDocumentId: avatar }]);
  }

  for (const r of marriages) {
    if (!isOwner && !r.both_open) continue;
    const md = monthDay(r.marriage_date);
    if (!md) continue;
    const a = fullName(r.a_given, r.a_surname);
    const b = fullName(r.b_given, r.b_surname);
    add({ type: 'anniversary', relationshipId: r.id, name: a + ' — ' + b }, r.marriage_date, md.year, md.month, md.day, [
      { id: r.a_id, name: a, avatarDocumentId: isOwner ? (r.a_avatar || null) : null },
      { id: r.b_id, name: b, avatarDocumentId: isOwner ? (r.b_avatar || null) : null }
    ]);
  }

  items.sort((x, y) => x.inDays - y.inDays || x.type.localeCompare(y.type) || x.name.localeCompare(y.name));
  const limited = window ? items : items.slice(0, ANNIVERSARY_LIMIT);
  return withTotal ? { items: limited, total: items.length } : limited;
}
