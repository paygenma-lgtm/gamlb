// Форматирование размера файлов в панели администратора.
// Двоичный счёт, как в Проводнике Windows: 1 КБ = 1024 Б.

const UNITS = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];

const roundValue = (n) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));

export function formatBytes(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
  if (value < 1024) return `${Math.round(value)} Б`;
  let unit = 0;
  let n = value;
  while (n >= 1024 && unit < UNITS.length - 1) { n /= 1024; unit += 1; }
  let text = roundValue(n);
  // 1023,95 КБ после округления стало бы «1024 КБ»: переходим в следующую единицу.
  if (Number(text) >= 1024 && unit < UNITS.length - 1) { n /= 1024; unit += 1; text = roundValue(n); }
  return `${text.replace('.', ',')} ${UNITS[unit]}`;
}
