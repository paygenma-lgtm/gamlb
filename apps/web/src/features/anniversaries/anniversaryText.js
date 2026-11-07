// Тексты и даты экрана «Дни рождения»: подписи с числом лет, плашка даты,
// заголовки месяцев, адрес миниатюры. Чистые функции без React: проверяются тестами.

const LOCALES = { de: 'de-DE', en: 'en-GB', ru: 'ru-RU' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const localeOf = lang => LOCALES[lang] || LOCALES.de;

// 1st, 2nd, 3rd, 4th; 11th–13th и 111th–113th всегда th.
export function ordinalEn(n) {
  const rest100 = n % 100;
  if (rest100 >= 11 && rest100 <= 13) return n + 'th';
  const rest10 = n % 10;
  if (rest10 === 1) return n + 'st';
  if (rest10 === 2) return n + 'nd';
  if (rest10 === 3) return n + 'rd';
  return n + 'th';
}

// Короткая подпись события с числом лет: «45-й день рождения», «18. Hochzeitstag».
export function kindText(lang, type, turns) {
  const n = Number(turns);
  if (lang === 'ru') {
    if (type === 'birthday') return `${n}-й день рождения`;
    if (type === 'death') return `${n}-я годовщина смерти`;
    return `${n}-я годовщина свадьбы`;
  }
  if (lang === 'en') {
    if (type === 'birthday') return `${ordinalEn(n)} birthday`;
    if (type === 'death') return `${ordinalEn(n)} death anniversary`;
    return `${ordinalEn(n)} wedding anniversary`;
  }
  if (type === 'birthday') return `${n}. Geburtstag`;
  if (type === 'death') return `${n}. Todestag`;
  return `${n}. Hochzeitstag`;
}

// nextDate приходит с сервера строкой YYYY-MM-DD; читаем её как дату в UTC,
// иначе часовой пояс браузера сдвинул бы число на день.
function utcDate(nextDate) {
  const [y, m, d] = String(nextDate).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

const stripDot = text => text.replace(/\.$/, '');

// Плашка даты: день недели, число, месяц (коротко, без точки).
export function dateBadge(lang, nextDate) {
  const date = utcDate(nextDate);
  const locale = localeOf(lang);
  return {
    weekday: stripDot(new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(date)),
    day: date.getUTCDate(),
    month: stripDot(new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(date))
  };
}

// Заголовок месяца «Ноябрь 2026»: название отдельно от года (в русском формат
// с годом добавляет «г.»).
export function monthLabel(lang, nextDate) {
  const date = utcDate(nextDate);
  const name = new Intl.DateTimeFormat(localeOf(lang), { month: 'long', timeZone: 'UTC' }).format(date);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${date.getUTCFullYear()}`;
}

// Список уже отсортирован сервером по близости даты; группируем подряд идущие
// записи одного месяца. Месяц берём из ближайшей даты, а не из года события.
export function groupByMonth(items, lang) {
  const groups = [];
  for (const item of items) {
    const key = String(item.nextDate).slice(0, 7);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(item);
    else groups.push({ key, label: monthLabel(lang, item.nextDate), items: [item] });
  }
  return groups;
}

// Миниатюра человека: только из двух настоящих UUID (путь собирается из ответа сервера).
export function thumbnailUrl(treeId, documentId) {
  if (!UUID.test(String(treeId || '')) || !UUID.test(String(documentId || ''))) return null;
  return `/api/trees/${treeId}/documents/${documentId}/thumbnail`;
}
