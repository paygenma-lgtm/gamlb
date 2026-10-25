// Формат занятого места во вкладке «Тариф и использование»: мегабайты с одним знаком
// после запятой. Двоичный счёт (1 МБ = 1 048 576 Б), как в adminFormat.formatBytes, но
// без перехода в ГБ: пустой архив — «0,0 МБ», 1 ГБ — «1024,0 МБ». Десятичный разделитель
// по языку: запятая в DE и RU, точка в EN. Без Intl: результат не зависит от ICU.
// Нет данных (null, не число, отрицательное) — «—».

const MB = 1048576;
const LANGS = {
  ru: { unit: 'МБ', comma: true },
  de: { unit: 'MB', comma: true },
  en: { unit: 'MB', comma: false }
};

export function formatMegabytes(bytes, lang = 'ru') {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  const { unit, comma } = LANGS[lang] || LANGS.ru;
  const text = (Math.round((bytes / MB) * 10) / 10).toFixed(1);
  return `${comma ? text.replace('.', ',') : text} ${unit}`;
}
