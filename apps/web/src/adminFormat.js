// Форматирование для панели администратора.

// Открытая жалоба: новая или в работе; без статуса — новая. Нет данных — null.
export function countOpenReports(reports) {
  if (!Array.isArray(reports)) return null;
  return reports.filter(report => {
    if (!report || typeof report !== 'object') return false;
    const status = report.status || 'new';
    return status === 'new' || status === 'reviewing';
  }).length;
}

// Число на пункте меню: пусто при нуле и без данных, 99+ при большом числе.
export function badgeText(count) {
  if (!count) return null;
  return count > 99 ? '99+' : String(count);
}

// Размер файлов: двоичный счёт, как в Проводнике Windows (1 КБ = 1024 Б); единицы и
// десятичный знак — на языке сайта.
const UNITS = {
  ru: { units: ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'], comma: true },
  de: { units: ['B', 'KB', 'MB', 'GB', 'TB'], comma: true },
  en: { units: ['B', 'KB', 'MB', 'GB', 'TB'], comma: false }
};

const roundValue = (n) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));

export function formatBytes(value, lang = 'ru') {
  const { units, comma } = UNITS[lang] || UNITS.ru;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
  if (value < 1024) return `${Math.round(value)} ${units[0]}`;
  let unit = 0;
  let n = value;
  while (n >= 1024 && unit < units.length - 1) { n /= 1024; unit += 1; }
  let text = roundValue(n);
  // 1023,95 КБ после округления стало бы «1024 КБ»: переходим в следующую единицу.
  if (Number(text) >= 1024 && unit < units.length - 1) { n /= 1024; unit += 1; text = roundValue(n); }
  return `${comma ? text.replace('.', ',') : text} ${units[unit]}`;
}
